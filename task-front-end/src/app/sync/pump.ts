import { Lane } from './lane';
import { SyncStatus } from './sync-status';

/**
 * Drains one queue, retrying with backoff for as long as it is stalled.
 *
 * The loop ends when the queue is empty rather than idling on a timer, so an app with nothing to
 * send makes no requests at all. Every trigger that could have produced work — a local write,
 * the radio returning, a login — starts it again.
 */
export class Pump {
  static readonly MIN_BACKOFF_MS = 1_000;
  static readonly MAX_BACKOFF_MS = 60_000;

  private running: Promise<void> | null = null;
  private stopping = false;
  private wake: (() => void) | null = null;

  constructor(
    private readonly lane: Pick<Lane<unknown>, 'drain'>,
    private readonly status: SyncStatus,
  ) {}

  /** Starts the loop, or ends the wait it is in. */
  start(): void {
    if (this.running !== null) {
      this.wake?.();
      return;
    }
    this.stopping = false;
    this.running = this.drainUntilEmpty().finally(() => (this.running = null));
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.wake?.();
    await this.running;
  }

  private async drainUntilEmpty(): Promise<void> {
    let backoff = Pump.MIN_BACKOFF_MS;
    while (!this.stopping) {
      let outcome;
      try {
        outcome = await this.lane.drain();
      } catch (error) {
        // Nothing above this frame is awaiting the pump, so an escaping rejection is an unhandled
        // one and no more. The only thing that reaches here is the store failing — a `5xx` is an
        // outcome, not a throw — and no amount of backoff fixes that.
        this.status.storeFailed(error);
        return;
      }
      if (outcome === 'drained') {
        return;
      }
      await this.sleep(backoff);
      backoff = Math.min(backoff * 2, Pump.MAX_BACKOFF_MS);

      // A retry that trusts what the last `online` event said is not a retry: if that event was
      // missed, every pass refuses itself and the queue waits for ever (`SyncStatus#refreshOnline`).
      const before = this.status.online();
      this.status.refreshOnline();
      if (!before && this.status.online()) {
        // And the ladder climbed while the radio was off says nothing about a live link, so it is
        // dropped rather than carried. Without this, coming back at the cap costs a full minute of
        // waiting *before* the first attempt and another full minute if that attempt is unlucky,
        // which is not a ceiling anything can be derived from.
        backoff = Pump.MIN_BACKOFF_MS;
      }
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.wake = finish;
    });
  }
}
