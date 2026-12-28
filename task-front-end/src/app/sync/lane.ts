import { inject, signal } from '@angular/core';

import { AuthService } from './auth';
import { SendOutcome, SendResult } from './sync-api';
import { SyncStatus } from './sync-status';

/** Why a drain stopped. */
export type DrainOutcome =
  /** Nothing left to send. */
  | 'drained'
  /** Stalled on `401`/`403`, in order, with the queue intact. */
  | 'unauthenticated'
  /** Stalled on `5xx`, a dead link or no radio at all, in order, with the queue intact. */
  | 'unreachable';

/**
 * One ordered queue of writes, and what each answer of the server does to it.
 *
 * | outcome | action |
 * | --- | --- |
 * | `2xx` | remove, advance |
 * | `400`/`404` | **drop, continue** — and put it where the user can see it |
 * | `401`/`403` | **stall, preserve order** — and when online, raise the login prompt |
 * | `5xx`/network | **stall, preserve order** — the caller retries with backoff |
 *
 * There are two: {@link Outbox} for task patches (ADR-0004) and {@link FocusOutbox} for focus changes
 * (ADR-0023). They share these rules and nothing else, so neither can hold up the other.
 *
 * `401`/`403` are the exception that had to be carved out of *`4xx` is permanently wrong*: they say
 * nothing about the item. Under the unamended rule, coming back online after a week away with an
 * expired refresh token discards the entire week of queued work into the failed-to-sync pile, one
 * item at a time, without ever naming authentication as the cause.
 */
export abstract class Lane<T> {
  private readonly auth = inject(AuthService);
  protected readonly status = inject(SyncStatus);

  /**
   * **How many items are waiting to go** — FE-027's number, and the appbar indicator's input
   * ([#58](https://github.com/stainii/task/issues/58)).
   *
   * It is read off the store rather than incremented: a counter maintained by hand is a second answer
   * that can drift from the queue it is counting.
   *
   * FE-027 exists because forty offline changes looked exactly like zero in portal, which is why
   * this is a count and not a flag.
   */
  readonly queued = signal(0);

  private draining: Promise<DrainOutcome> | null = null;

  protected abstract pending(): Promise<readonly T[]>;

  protected abstract pendingCount(): Promise<number>;

  protected abstract send(item: T): Promise<SendResult>;

  /** The server has it. Takes it out of the queue. */
  protected abstract accepted(item: T): Promise<void>;

  /** The server will never take it. Takes it out of the queue, and keeps it where a human sees it. */
  protected abstract refused(item: T, status: number): Promise<void>;

  /**
   * Re-reads the queue's length.
   *
   * Called wherever something was written that a drain has not yet seen — a local write — so the
   * indicator moves at the moment of the act rather than one network round trip later. **It reports
   * a store failure rather than throwing it**, per `SyncStatus`'s ordering rule: its callers are
   * fire-and-forget, and the app is already unusable when this is what fails.
   */
  async refreshQueued(): Promise<void> {
    try {
      this.queued.set(await this.pendingCount());
    } catch (error) {
      this.status.storeFailed(error);
    }
  }

  /**
   * Sends what is queued, oldest first, until the queue is empty or something stops it.
   *
   * Single-flight, and re-reading the queue on every pass rather than taking a copy: an item made
   * while a drain is running is picked up by that drain, so a write during a slow sync does not
   * have to wait for the next trigger.
   */
  drain(): Promise<DrainOutcome> {
    this.draining ??= this.drainOnce().finally(() => (this.draining = null));
    return this.draining;
  }

  private async drainOnce(): Promise<DrainOutcome> {
    for (;;) {
      // Read once and counted here rather than through a separate query: this is the one place that
      // sees the queue's length on every pass, so the indicator cannot disagree with the drain.
      const pending = await this.pending();
      this.queued.set(pending.length);
      const [next] = pending;
      if (next === undefined) {
        return 'drained';
      }

      // Offline is not a verdict on the item, and it is not worth a request that cannot succeed.
      // Checked here rather than only reacting to the failure, so that a week offline is a week of
      // silence rather than a week of failed requests.
      if (!this.status.online()) {
        return 'unreachable';
      }

      // The same guard, one layer in: a token this client could not *ask* for says nothing about
      // the session, so the item waits exactly as it waits for a radio (#94). Only `no-session`
      // goes out bare, and only its `401` is allowed to raise the prompt below.
      if ((await this.auth.token()).kind === 'unknown') {
        return 'unreachable';
      }

      const { outcome, status } = await this.send(next);
      if (outcome === 'accepted') {
        // The server just accepted this device's token, so there is nothing to ask for.
        this.auth.loginRequired.set(false);
        await this.accepted(next);
        await this.status.succeeded();
        continue;
      }
      if (outcome === 'rejected' || outcome === 'orphan') {
        await this.refused(next, status);
        // The server answered, which is the fact the banners are about. It refused this item; it
        // is not down.
        await this.status.succeeded();
        continue;
      }
      return this.stall(outcome);
    }
  }

  private stall(outcome: Extract<SendOutcome, 'unauthenticated' | 'unreachable'>): DrainOutcome {
    if (outcome === 'unauthenticated') {
      // The prompt is raised *because a sync needs it*, at the moment it is needed — and only when
      // there is something to prompt for. Offline the outbox simply waits.
      this.auth.loginRequired.set(this.status.online());
      return 'unauthenticated';
    }
    this.status.unreachable();
    return 'unreachable';
  }
}
