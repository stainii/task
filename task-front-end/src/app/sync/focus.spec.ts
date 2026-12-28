import { TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
      providers: [{ provide: FocusApi, useValue: { weeks: () => answer() } }],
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
});
