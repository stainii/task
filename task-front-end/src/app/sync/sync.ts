import { computed, effect, inject, Injectable } from '@angular/core';

import { LocalStore } from '../store/local-store';
import { QueuedFocusChange } from '../domain/focus-changes';
import { Task, TaskPatch } from '../domain/task';
import { AuthService } from './auth';
import { FocusService } from './focus';
import { FocusOutbox } from './focus-outbox';
import { Outbox } from './outbox';
import { Pump } from './pump';
import { PatchStream } from './stream';
import { SyncStatus } from './sync-status';
import { TemplateService } from './templates';

/**
 * The half of the app that talks to the server, and what happens when it cannot.
 *
 * Everything underneath is deliberately separable: {@link Outbox} is the write side for tasks,
 * {@link FocusOutbox} the one for focus blocks,
 * {@link PatchStream} the read side, {@link SyncStatus} what both of them know about the world.
 * This class starts them, feeds them the browser's own signals, and is the one surface the rest of
 * the app sees.
 *
 * **Nothing here is a precondition for the app being usable.** {@link start} is called after the
 * first paint, the store having already rendered whatever this device holds. An expired token, a
 * dead server and a train tunnel all degrade the client to offline mode; none of them is a login
 * screen (ADR-0004: *authenticate to sync, not to see*).
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly store = inject(LocalStore);
  private readonly outbox = inject(Outbox);
  private readonly focusOutbox = inject(FocusOutbox);
  private readonly stream = inject(PatchStream);
  private readonly status = inject(SyncStatus);
  private readonly auth = inject(AuthService);

  /**
   * The template list, which is fetched rather than streamed.
   *
   * Templates are online-write-only and are not patched, so they have no place in the outbox or the
   * stream — but they are *read* offline by the reminding list, the omnibox's rows and ADR-0011's
   * mint, so the fetch rides with the same two moments the rest of sync starts on: boot, and the
   * radio coming back.
   */
  private readonly templates = inject(TemplateService);

  /** The focus weeks: fetched like the templates, and also when the app is shown again (ADR-0023). */
  private readonly focus = inject(FocusService);

  /** Bumped whenever sync changed the local store. #57's overview reacts to this and re-reads. */
  readonly revision = this.status.revision;

  /** ADR-0009's first fact: when a sync last actually worked. */
  readonly lastSyncedAt = this.status.lastSyncedAt;

  /**
   * ADR-0009's first banner: **online but not syncing.**
   *
   * The two halves are what makes it need no threshold — a train tunnel is `online === false` and
   * says nothing, while a server that will not answer a device with a working radio is wrong
   * *immediately*. Exactly the case ADR-0004 is built to conceal, since the outbox stalls silently
   * by design.
   */
  readonly onlineButNotSyncing = computed(() => this.status.online() && !this.status.reachable());

  /** Something is queued that a human has to see: FE-029's failed-to-sync list. */
  readonly failures = this.outbox.needsAttention;

  /** The focus changes the server refused. All of them are for a human to see (ADR-0023). */
  readonly refusedFocusChanges = this.focusOutbox.refusals;

  /** How many changes are waiting to go, in both queues — FE-027's number, on the appbar (#58). */
  readonly queued = computed(() => this.outbox.queued() + this.focusOutbox.queued());

  /**
   * The browser's own answer about the radio, which says nothing about the server.
   *
   * Exposed beside {@link onlineButNotSyncing} rather than folded into it, because the appbar
   * indicator is about *this device* and the banner is about *the server*: a train tunnel is a
   * glyph and a dead server is a sentence, and they are two different facts.
   */
  readonly online = this.status.online;

  /** A sync needs authentication and the device is online, so there is something to prompt for. */
  readonly loginRequired = this.auth.loginRequired;

  /**
   * The local store could not be reached at all — a private window, a quota refusal, a corrupt
   * database. Nothing works in that state: this app *is* its store. #63 has the screen for it.
   */
  readonly storeUnavailable = this.status.storeUnavailable;

  /** One per queue, so a queue that is stuck never holds up the other. */
  private readonly pumps = [this.outbox, this.focusOutbox].map(
    (lane) => new Pump(lane, this.status),
  );

  private started = false;

  /** What the last reaction to the radio was about, so that only a *change* provokes another. */
  private radioWasOn = true;

  /**
   * Everything the radio coming back deserves, wherever the news came from.
   *
   * An effect on the fact rather than a call at each place that could discover it, and that is the
   * point: the browser's `online` event, the outbox's retry and the stream's retry can each be the
   * first to find out, and they race. Written as a hand-off from whichever one noticed, the other
   * two see a signal that is *already* true, conclude nothing changed, and the work silently
   * belongs to nobody — which is how the template fetch went missing in the first draft of
   * [#69](https://github.com/stainii/task/issues/69). The signal changing is the one event that
   * happens exactly once however it was learned.
   */
  private readonly radio = effect(() => {
    const on = this.status.online();
    const returned = on && !this.radioWasOn;
    this.radioWasOn = on;
    if (!returned || !this.started) {
      return;
    }
    this.stream.nudge();
    this.send();
    void this.templates.refresh();
    void this.focus.refresh();
  });

  /**
   * Unregisters the browser listeners on {@link stop}.
   *
   * Not tidiness: a stopped service that still reacts to `online` keeps draining an outbox nobody
   * asked it to drain, and every `start()` after a `stop()` adds another listener beside the last.
   */
  private listeners: AbortController | null = null;

  /**
   * Opens the store, restores what was known before the tab, and starts both loops.
   *
   * Idempotent, and it never throws for a reason the network is responsible for: the caller is the
   * app shell, and there is nothing it could usefully do about a server that is down.
   */
  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;

    try {
      await this.store.ready();
      await this.status.restore();
      await this.outbox.restore();
      await this.focusOutbox.restore();
    } catch (error) {
      this.status.storeFailed(error);
      return;
    }
    this.status.changed();

    if (typeof window !== 'undefined') {
      // The browser's own answer about the radio. It is not a promise that the server is up, which
      // is why `reachable` exists beside it — but going *offline* is worth knowing at once, because
      // it is the difference between waiting quietly and reporting a fault.
      const listeners = new AbortController();
      this.listeners = listeners;
      // Both events do the same one thing, which is why they are registered together: **neither is
      // believed.** An event is the notice that the radio changed and `navigator.onLine` is what it
      // changed to, so each one is a prompt to go and ask. What to *do* about the answer is not
      // decided here either — see the `radio` effect above.
      for (const event of ['online', 'offline']) {
        window.addEventListener(event, () => this.status.refreshOnline(), {
          signal: listeners.signal,
        });
      }
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.visibilityState === 'visible') {
            void this.focus.refresh();
          }
        },
        { signal: listeners.signal },
      );
    }

    this.stream.start();
    this.send();
    void this.templates.refresh();
    void this.focus.refresh();
  }

  /**
   * Records a patch this device made, and asks for it to be sent.
   *
   * **This resolves only once the patch is durably in the outbox** (ADR-0004): a failed IndexedDB
   * write rejects here, so the caller can decline to acknowledge the edit. Otherwise a quota error
   * or an evicted store looks exactly like a successful tick, and no error report can fix that —
   * which is the whole of ADR-0009's argument against front-end telemetry.
   *
   * Sending is *not* awaited. The local write is the acknowledgement; the network is weather.
   */
  async record(patch: TaskPatch): Promise<Task | null> {
    const task = await this.store.recordLocalPatch(patch);
    this.status.changed();
    // Unawaited, and deliberately: the acknowledgement this method makes is *the patch is durably
    // in the outbox*, so a count that failed to be read may not turn a successful write into a
    // rejection. The drain sets the same number a moment later; this only makes the indicator move
    // at the moment of the act rather than one round trip after it.
    void this.outbox.refreshQueued();
    this.send();
    return task;
  }

  /** Records what the user did to a focus block. What {@link record} says about resolving holds here too. */
  async recordFocusChange(queued: QueuedFocusChange): Promise<void> {
    await this.store.recordFocusChange(queued);
    this.status.changed();
    void this.focusOutbox.refreshQueued();
    this.send();
  }

  /**
   * Records several patches **in order**, and answers with the one an undo should name.
   *
   * The two callers are ADR-0014's two capture paths, and they mint the same patches by
   * construction — the templates list's ✓ and the omnibox's template rows both go through
   * `didItPatches`. Recording them was written out twice, comment and all, which is the duplication
   * the shared `DateConfirm` and `UndoToast` already argued against: the paths differ only in how
   * the thing was chosen.
   *
   * **The last patch is the one undo names**, and that is a rule rather than an off-by-one. Voiding
   * the *creation* of a task minted here would complete it instead — the fold cannot un-create — so
   * naming the completion is what actually takes it back.
   */
  async recordAll(patches: readonly TaskPatch[]): Promise<TaskPatch> {
    for (const patch of patches) {
      await this.record(patch);
    }
    return patches[patches.length - 1];
  }

  /** Raises the login prompt the stall asked for, and resumes both loops behind it. */
  async login(): Promise<void> {
    await this.auth.login();
    this.auth.loginRequired.set(false);
    this.stream.nudge();
    this.send();
  }

  /** #63's log-out item. The app keeps working afterwards: it renders from IndexedDB, not from a session. */
  logout(): Promise<void> {
    return this.auth.logout();
  }

  /**
   * Forgets one refused change — the user has seen it.
   *
   * Both queues are asked, here and in {@link sendAgain}. An id is unique, and the queue that does not
   * know it does nothing.
   */
  async forget(id: string): Promise<void> {
    await this.outbox.forget(id);
    await this.focusOutbox.forget(id);
  }

  /**
   * *Fix and retry*: queues a refused change again and starts the pump.
   *
   * The pump is started here rather than in the outbox for the same reason every other trigger is:
   * this class owns when the app reaches the network, and the outbox only ever answers *what
   * happened when it did*.
   */
  async sendAgain(id: string): Promise<void> {
    await this.outbox.sendAgain(id);
    await this.focusOutbox.sendAgain(id);
    this.send();
  }

  async stop(): Promise<void> {
    this.listeners?.abort();
    this.listeners = null;
    await Promise.all(this.pumps.map((pump) => pump.stop()));
    await this.stream.stop();
    this.started = false;
  }

  private send(): void {
    this.pumps.forEach((pump) => pump.start());
  }
}
