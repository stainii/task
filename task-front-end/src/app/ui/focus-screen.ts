import { DestroyRef, effect, inject, PendingTasks, Signal, signal } from '@angular/core';

import { NOW } from '../clock';
import { IsoDate, today } from '../domain/dates';
import { covers, FocusWeeks, Minute, minuteAt, Topic } from '../domain/focus';
import { FocusService } from '../sync/focus';
import { SyncService } from '../sync/sync';

/** Short enough that a block opens within seconds of its start. */
const TICK_MS = 5_000;

/** How soon a screen follows a change made on another device (ADR-0023). */
const FETCH_MS = 60_000;

const TOPIC_COLOURS = 6;

export interface FocusScreen {
  readonly today: Signal<IsoDate>;
  readonly minute: Signal<Minute>;
  /** Reads the store again. */
  reload(): Promise<void>;
  /** Does something to this block or task and reads the store again. A second tap in the meantime does nothing. */
  once(id: string, act: () => Promise<void>): Promise<void>;
}

/**
 * What the Focus and the Week screen have in common: they follow the clock, fetch while they are on
 * screen, and render from the local store. Call it where `inject` works.
 *
 * `read` takes from the store what the screen shows. It runs now, and whenever the store changed.
 */
export function focusScreen(read: () => Promise<void>): FocusScreen {
  const now = inject(NOW);
  const sync = inject(SyncService);
  const focus = inject(FocusService);
  const pending = inject(PendingTasks);

  const day = signal(today(now()));
  const minute = signal(minuteAt(now()));

  const tick = () => {
    day.set(today(now()));
    minute.set(minuteAt(now()));
  };

  const reload = async () => {
    try {
      await read();
      tick();
    } catch (error) {
      // Nobody awaits this, and `SyncStatus.storeUnavailable` already says so on screen.
      console.error('The focus weeks could not be read from the local store.', error);
    }
  };

  const busy = new Set<string>();
  const once = async (id: string, act: () => Promise<void>) => {
    if (busy.has(id)) {
      return;
    }
    busy.add(id);
    try {
      await act();
      await reload();
    } finally {
      busy.delete(id);
    }
  };

  effect(() => {
    sync.revision();
    void pending.run(reload);
  });

  void focus.refresh();

  const timer = setInterval(tick, TICK_MS);
  const fetching = setInterval(() => {
    if (document.visibilityState === 'visible') {
      void focus.refresh();
    }
  }, FETCH_MS);
  // A hidden page's timers are held back, so a phone that wakes up would show an old minute.
  document.addEventListener('visibilitychange', tick);
  inject(DestroyRef).onDestroy(() => {
    clearInterval(timer);
    clearInterval(fetching);
    document.removeEventListener('visibilitychange', tick);
  });

  return { today: day.asReadonly(), minute: minute.asReadonly(), reload, once };
}

/** Why this day cannot be shown, in words. Null when it can, or when the store has not answered yet. */
export function whyNoWeek(weeks: FocusWeeks | null | undefined, day: IsoDate): string | null {
  if (weeks === undefined) {
    return null;
  }
  if (weeks === null || !covers(weeks, day)) {
    return 'This week is not on this device yet. It arrives when the server answers.';
  }
  return weeks.topics.length === 0 ? 'There is no base week yet.' : null;
}

/** The colour of a topic, by its place in the priority order. */
export function topicColour(topic: Topic, topics: readonly Topic[]): string {
  return `var(--app-topic-${(topics.indexOf(topic) % TOPIC_COLOURS) + 1})`;
}
