import { computed, inject, Injectable, signal } from '@angular/core';

import { NOW } from '../clock';
import { SyncFailure } from '../domain/sync';
import { TaskPatch } from '../domain/task';
import { LocalStore } from '../store/local-store';
import { Lane } from './lane';
import { SendResult, SyncApi } from './sync-api';

/**
 * The write side for tasks: one ordered queue, drained strictly in order.
 *
 * **Strict order is what makes "the first patch is the create" safe** (ADR-0004) — and it has a
 * sharp edge, because one undeliverable patch would otherwise block everything behind it for ever
 * while the app still looks fine, local state being authoritative for display. Hence the rules in
 * {@link Lane}.
 */
@Injectable({ providedIn: 'root' })
export class Outbox extends Lane<TaskPatch> {
  private readonly store = inject(LocalStore);
  private readonly api = inject(SyncApi);
  private readonly now = inject(NOW);

  /**
   * The patches the server refused permanently — FE-029's failed-to-sync list.
   *
   * ADR-0014 puts it on the overview as a band ([#58](https://github.com/stainii/task/issues/58)),
   * not behind `⋯`: a dropped patch is data loss, and the whole reason it is dropped rather than
   * retried is that no amount of retrying will help.
   */
  readonly failures = signal<readonly SyncFailure[]>([]);

  /**
   * The failures a human actually has to look at: the `400`s.
   *
   * A `400` is the client's own work going missing — a create that did not carry every field, a
   * value that does not parse — and nobody but the author can decide what it should have been. A
   * `404` is an orphan, which ADR-0004 treats as a client bug rather than a legitimate state: worth
   * keeping as evidence, not worth interrupting a day over. #58 renders this one.
   */
  readonly needsAttention = computed(() =>
    this.failures().filter((failure) => failure.status !== 404),
  );

  async restore(): Promise<void> {
    this.failures.set(await this.store.failures());
    this.queued.set(await this.store.pendingCount());
  }

  /** Forgets one failure. The patch stays in the task's history; only the notice goes. */
  async forget(patchId: string): Promise<void> {
    await this.store.forgetFailure(patchId);
    this.failures.set(await this.store.failures());
  }

  /**
   * *Fix and retry*: queues a refused patch again and takes its notice off the band.
   *
   * The notice goes because it has been **acted on**, not because the patch has succeeded — if the
   * server refuses it a second time it comes back through the ordinary drop path, which is the only
   * shape in which this cannot quietly lose the fact. Nothing here sends: `SyncService` owns the
   * pump, and this class never decides when to reach the network.
   */
  async sendAgain(patchId: string): Promise<void> {
    await this.store.sendAgain(patchId);
    await this.forget(patchId);
    await this.refreshQueued();
  }

  protected override pending(): Promise<readonly TaskPatch[]> {
    return this.store.pending();
  }

  protected override pendingCount(): Promise<number> {
    return this.store.pendingCount();
  }

  protected override send(patch: TaskPatch): Promise<SendResult> {
    return this.api.send(patch);
  }

  protected override accepted(patch: TaskPatch): Promise<void> {
    return this.store.stopSending(patch.id);
  }

  protected override async refused({ id, taskId }: TaskPatch, status: number): Promise<void> {
    await this.store.stopSending(id);
    await this.store.recordFailure({
      patchId: id,
      taskId,
      status,
      at: this.now().toISOString(),
    });
    this.failures.set(await this.store.failures());
  }
}
