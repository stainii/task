import { inject, Injectable, signal } from '@angular/core';

import { QueuedFocusChange, RefusedFocusChange } from '../domain/focus-changes';
import { LocalStore } from '../store/local-store';
import { FocusService } from './focus';
import { FocusApi } from './focus-api';
import { DrainOutcome, Lane } from './lane';
import { SendResult } from './sync-api';

/**
 * The write side for focus blocks, in a queue of its own (ADR-0023).
 *
 * Unlike for tasks, a `404` is for a human to see as well. It has an honest cause: the block was ticked
 * off without a connection, while another device removed it.
 */
@Injectable({ providedIn: 'root' })
export class FocusOutbox extends Lane<QueuedFocusChange> {
  private readonly store = inject(LocalStore);
  private readonly api = inject(FocusApi);
  private readonly focus = inject(FocusService);

  /** The changes the server refused, oldest first. */
  readonly refusals = signal<readonly RefusedFocusChange[]>([]);

  /** Whether the server took or refused something since the last fetch. */
  private outdated = false;

  async restore(): Promise<void> {
    this.refusals.set(await this.store.refusedFocusChanges());
    this.queued.set(await this.store.pendingFocusCount());
  }

  async forget(changeId: string): Promise<void> {
    await this.store.forgetRefusedFocusChange(changeId);
    this.refusals.set(await this.store.refusedFocusChanges());
  }

  async sendAgain(changeId: string): Promise<void> {
    await this.store.sendFocusChangeAgain(changeId);
    await this.restore();
    this.status.changed();
  }

  /**
   * Fetches the weeks once the queue is empty, and not after every change in it.
   *
   * It also reads the refusals again. Two tabs share one queue, so the other tab may have been refused.
   */
  override async drain(): Promise<DrainOutcome> {
    const outcome = await super.drain();
    this.refusals.set(await this.store.refusedFocusChanges());
    if (this.outdated) {
      this.outdated = false;
      void this.focus.refresh();
    }
    return outcome;
  }

  protected override pending(): Promise<readonly QueuedFocusChange[]> {
    return this.store.pendingFocusChanges();
  }

  protected override pendingCount(): Promise<number> {
    return this.store.pendingFocusCount();
  }

  protected override send({ change }: QueuedFocusChange): Promise<SendResult> {
    return this.api.send(change);
  }

  protected override async accepted(queued: QueuedFocusChange): Promise<void> {
    this.focus.ignoreEarlierAnswers();
    this.outdated = true;
    await this.store.focusChangeAccepted(queued);
  }

  protected override async refused(queued: QueuedFocusChange, status: number): Promise<void> {
    this.outdated = true;
    await this.store.focusChangeRefused(queued, status);
    this.refusals.set(await this.store.refusedFocusChanges());
    // The block is open again on screen.
    this.status.changed();
  }
}
