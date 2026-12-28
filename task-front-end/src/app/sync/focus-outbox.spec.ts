import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';

import { FocusWeeks } from '../domain/focus';
import { FocusChange } from '../domain/focus-changes';
import { aQueuedChange, someWeeks } from '../domain/focus.mother';
import { LocalStore } from '../store/local-store';
import { flush } from '../testing';
import { AuthService } from './auth';
import { FocusService } from './focus';
import { FocusApi } from './focus-api';
import { FocusOutbox } from './focus-outbox';
import { SendResult } from './sync-api';

/** What is different from the queue for tasks. The rules they share are in `outbox.spec.ts`. */
describe('the queue of focus changes', () => {
  const FIRST = aQueuedChange();
  const SECOND = aQueuedChange();

  let outbox: FocusOutbox;
  let store: LocalStore;
  let sent: string[];
  let fetches: number;
  let answers: Map<string, SendResult>;
  let weeks: () => Promise<FocusWeeks>;

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    sent = [];
    fetches = 0;
    answers = new Map();
    weeks = () => Promise.reject(new Error('no answer'));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FocusApi,
          useValue: {
            weeks: () => {
              fetches++;
              return weeks();
            },
            send: (change: FocusChange) => {
              sent.push(change.id);
              return Promise.resolve(
                answers.get(change.id) ?? { outcome: 'accepted', status: 200 },
              );
            },
          },
        },
      ],
    });
    TestBed.inject(AuthService).token = () => Promise.resolve({ kind: 'token', value: 'a-token' });
    outbox = TestBed.inject(FocusOutbox);
    store = TestBed.inject(LocalStore);
    await store.replaceFocusWeeks(someWeeks());
    await store.recordFocusChange(FIRST);
    await store.recordFocusChange(SECOND);
  });

  const shown = async () => (await store.focusWeeks())?.changes.map((change) => change.id);

  it('sends in order, keeps showing what it sent, and then fetches once', async () => {
    expect(await outbox.drain()).toBe('drained');

    expect(sent).toEqual([FIRST.change.id, SECOND.change.id]);
    expect(outbox.queued()).toBe(0);
    expect(await shown()).toEqual([FIRST.change.id, SECOND.change.id]);
    expect(fetches).toBe(1);
  });

  it.each([
    ['rejected', 400],
    ['orphan', 404],
  ] as const)('drops a change that was %s, shows it, and goes on', async (outcome, status) => {
    answers.set(FIRST.change.id, { outcome, status });

    expect(await outbox.drain()).toBe('drained');

    expect(sent).toEqual([FIRST.change.id, SECOND.change.id]);
    expect(outbox.refusals()).toEqual([{ ...FIRST, status }]);
    expect(await shown()).toEqual([SECOND.change.id]);
    expect(fetches).toBe(1);
  });

  it('keeps everything while the server is down, and does not fetch', async () => {
    answers.set(FIRST.change.id, { outcome: 'unreachable', status: 503 });

    expect(await outbox.drain()).toBe('unreachable');

    expect(await store.pendingFocusChanges()).toEqual([FIRST, SECOND]);
    expect(outbox.queued()).toBe(2);
    expect(fetches).toBe(0);
  });

  it('shows a refusal until it is dealt with, also after a reload', async () => {
    answers.set(FIRST.change.id, { outcome: 'orphan', status: 404 });
    answers.set(SECOND.change.id, { outcome: 'rejected', status: 400 });
    await outbox.drain();
    outbox.refusals.set([]);
    await outbox.restore();
    expect(outbox.refusals()).toHaveLength(2);

    await outbox.forget(FIRST.change.id);
    await outbox.sendAgain(SECOND.change.id);

    expect(outbox.refusals()).toEqual([]);
    expect(outbox.queued()).toBe(1);
    expect(await shown()).toEqual([SECOND.change.id]);
  });

  it('shows what another tab was refused', async () => {
    await store.focusChangeRefused(FIRST, 404);

    await outbox.drain();

    expect(outbox.refusals()).toEqual([{ ...FIRST, status: 404 }]);
  });

  it('is not undone on screen by an answer from before the server had the change', async () => {
    let arrive: (weeks: FocusWeeks) => void = () => undefined;
    weeks = () => new Promise((resolve) => (arrive = resolve));
    const fetching = TestBed.inject(FocusService).refresh();
    const withoutTheChanges = arrive;

    await outbox.drain();
    withoutTheChanges(someWeeks());
    await fetching;
    await flush();

    expect(await shown()).toEqual([FIRST.change.id, SECOND.change.id]);
  });
});
