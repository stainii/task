import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BaseWeek } from '../domain/base-week';
import { FocusWeeks } from '../domain/focus';
import { someWeeks } from '../domain/focus.mother';
import { LocalStore } from '../store/local-store';
import { FocusService } from './focus';
import { FocusApi } from './focus-api';
import { SyncStatus } from './sync-status';

describe('fetching the focus weeks', () => {
  let service: FocusService;
  let store: LocalStore;
  let status: SyncStatus;
  let answer: () => Promise<FocusWeeks>;

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    answer = () => Promise.resolve(someWeeks());
    TestBed.configureTestingModule({
      providers: [
        { provide: FocusApi, useValue: { weeks: () => answer(), saveBaseWeek: () => undefined } },
      ],
    });
    service = TestBed.inject(FocusService);
    store = TestBed.inject(LocalStore);
    status = TestBed.inject(SyncStatus);
  });

  it('stores the answer, and says that the store changed', async () => {
    const before = status.revision();

    await service.refresh();

    expect(await store.focusWeeks()).toEqual(someWeeks());
    expect(status.revision()).toBeGreaterThan(before);
  });

  it('fetches the weeks again after it saved the base week', async () => {
    const saved: BaseWeek[] = [];
    vi.spyOn(TestBed.inject(FocusApi), 'saveBaseWeek').mockImplementation((week) => {
      saved.push(week);
      answer = () => Promise.resolve(someWeeks({ revision: 'revision-2' }));
      return Promise.resolve();
    });
    const week: BaseWeek = {
      revision: 'revision-1',
      topics: [],
      fixedHours: [],
      allowedMoments: [],
    };

    await service.saveBaseWeek(week);

    expect(saved).toEqual([week]);
    expect((await store.focusWeeks())?.revision).toBe('revision-2');
  });

  it('turns a day off and on, and fetches the weeks again after each', async () => {
    const sent: string[] = [];
    const api = TestBed.inject(FocusApi);
    api.turnDayOff = (day, since) => {
      sent.push(`off ${day} ${since.toISOString()}`);
      answer = () => Promise.resolve(someWeeks({ daysOff: [{ day, since: since.toISOString() }] }));
      return Promise.resolve();
    };
    api.turnDayOn = (day) => {
      sent.push(`on ${day}`);
      answer = () => Promise.resolve(someWeeks());
      return Promise.resolve();
    };

    await service.turnDayOff('2026-05-14', new Date('2026-05-13T10:00:00Z'));
    expect((await store.focusWeeks())?.daysOff).toHaveLength(1);

    await service.turnDayOn('2026-05-14');
    expect((await store.focusWeeks())?.daysOff).toEqual([]);
    expect(sent).toEqual(['off 2026-05-14 2026-05-13T10:00:00.000Z', 'on 2026-05-14']);
  });

  it('keeps what it holds when the server cannot be reached', async () => {
    await service.refresh();
    answer = () => Promise.reject(new Error('offline'));

    await service.refresh();

    expect(await store.focusWeeks()).toEqual(someWeeks());
    expect(status.reachable()).toBe(false);
  });

  it('blames the store and not the network when the answer cannot be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(store, 'replaceFocusWeeks').mockRejectedValue(new Error('no storage here'));

    await service.refresh();

    expect(status.storeUnavailable()).toBe(true);
    expect(status.reachable()).toBe(true);
    vi.restoreAllMocks();
  });

  it('does not fetch while the radio is off, and does not report the server as down', async () => {
    let asked = 0;
    answer = () => {
      asked++;
      return Promise.reject(new Error('offline'));
    };
    status.online.set(false);

    await service.refresh();

    expect(asked).toBe(0);
    expect(status.reachable()).toBe(true);
  });

  it('does not let an older answer replace a newer one', async () => {
    const old = someWeeks({ monday: '2026-05-04' });
    let arrive: (weeks: FocusWeeks) => void = () => undefined;
    answer = () => new Promise((resolve) => (arrive = resolve));
    const slow = service.refresh();
    answer = () => Promise.resolve(someWeeks());
    await service.refresh();

    arrive(old);
    await slow;

    expect((await store.focusWeeks())?.monday).toBe('2026-05-11');
  });
});
