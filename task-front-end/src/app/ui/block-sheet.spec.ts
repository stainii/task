import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../clock';
import { BlockNow, blocksNow, FocusBlock, FocusWeeks } from '../domain/focus';
import { aBlock, aChange, anAllowedMoment, aTopic, someWeeks } from '../domain/focus.mother';
import { LocalStore } from '../store/local-store';
import { AuthService } from '../sync/auth';
import { FocusApi } from '../sync/focus-api';
import { SyncApi } from '../sync/sync-api';
import { SyncService } from '../sync/sync';
import { flush, radio } from '../testing';
import { BlockSheet } from './block-sheet';
import { BlockSheets } from './block-sheets';
import { Overlays } from './overlays';
import { Toast, Toasts } from './toasts';

/** The sheet over the real store and the real queue, without a connection. So all of it works offline. */

let now: Date;
let fixture: ComponentFixture<BlockSheet> | null;

async function open(weeks: FocusWeeks, block: FocusBlock): Promise<void> {
  await TestBed.inject(LocalStore).replaceFocusWeeks(weeks);
  await openAgain(block);
}

async function openAgain(block: FocusBlock): Promise<void> {
  fixture?.destroy();
  TestBed.inject(BlockSheets).open(block.id);
  fixture = TestBed.createComponent(BlockSheet);
  fixture.componentRef.setInput('blockId', block.id);
  await settle();
}

/** An act goes through several writes to the store. */
async function settle(): Promise<void> {
  for (let pass = 0; pass < 50; pass++) {
    await flush();
    await fixture?.whenStable();
  }
}

function element(): HTMLElement {
  return fixture?.nativeElement as HTMLElement;
}

function texts(selector: string): string[] {
  return [...element().querySelectorAll(selector)].map((node) =>
    [...node.childNodes]
      // Angular leaves comments behind.
      .filter((child) => child.nodeType !== Node.COMMENT_NODE)
      .map((child) => child.textContent?.trim() ?? '')
      .filter((words) => words !== '')
      .join(', ')
      .replace(/\s+/g, ' '),
  );
}

function button(name: string): HTMLButtonElement | undefined {
  return [...element().querySelectorAll<HTMLButtonElement>('.sheet button')].find((found) =>
    found.textContent?.trim().startsWith(name),
  );
}

async function tap(name: string): Promise<void> {
  const found = button(name);
  if (found === undefined) {
    throw new Error(`There is no button ${name}.`);
  }
  found.click();
  await settle();
}

async function fill(selector: string, value: string): Promise<void> {
  const field = element().querySelector<HTMLInputElement | HTMLSelectElement>(selector);
  if (field === null) {
    throw new Error(`There is no ${selector}.`);
  }
  field.value = value;
  field.dispatchEvent(new Event(selector === 'select' ? 'change' : 'input'));
  await settle();
}

function toast(): Extract<Toast, { kind: 'undoable' }> {
  const showing = TestBed.inject(Toasts).showing();
  if (showing?.kind !== 'undoable') {
    throw new Error('There is no undo on screen.');
  }
  return showing;
}

async function undo(): Promise<void> {
  toast().undo();
  await settle();
}

async function stored(block: FocusBlock): Promise<Partial<BlockNow['block']> & { status: string }> {
  const weeks = await TestBed.inject(LocalStore).focusWeeks();
  const found = blocksNow(weeks as FocusWeeks).find((entry) => entry.block.id === block.id);
  return {
    status: [found?.status, found?.reason].filter(Boolean).join(' '),
    day: found?.block.day,
    start: found?.block.start,
  };
}

describe('the block sheet', () => {
  const piano = aTopic({ name: 'Piano', whenMissed: 'RESCHEDULE' });
  const chores = aTopic({ name: 'Chores', whenMissed: 'LAPSE' });
  const topics = [piano, chores];
  /** It is Wednesday at noon, so this one is missed. */
  const missed = aBlock(piano, { day: '2026-05-11' });
  const tonight = aBlock(piano);
  const allowedMoments = [
    anAllowedMoment({ weekday: 'FRIDAY', start: '20:30', costsFreeTime: true }),
    anAllowedMoment({ weekday: 'SUNDAY', start: '10:00' }),
  ];
  const weeks = someWeeks({ topics, allowedMoments, blocks: [missed, tonight] });

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    // The interval alone: the fake IndexedDB needs the other timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    now = new Date('2026-05-13T12:00:00');
    radio(false);
    fixture = null;
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: () => now },
        { provide: AuthService, useValue: { token: () => Promise.resolve({ kind: 'unknown' }) } },
        { provide: SyncApi, useValue: {} },
        { provide: FocusApi, useValue: {} },
      ],
    });
  });

  afterEach(async () => {
    fixture?.destroy();
    await TestBed.inject(SyncService).stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers done, the free moments of this week, and not doing it', async () => {
    await open(weeks, tonight);

    expect(texts('h2, h3')).toEqual(['Piano', 'Move to', 'Not doing this']);
    expect(texts('.when')).toEqual(['Wednesday 13 May, 18:00 · 1 h']);
    expect(texts('.moments button')).toEqual(['Friday 20:30, costs free time', 'Sunday 10:00']);
    expect(texts('app-not-done-reasons button')).toEqual([
      'Family',
      'Something else',
      'Not in the mood',
      'No reason',
    ]);
  });

  it('ticks off the block and closes', async () => {
    await open(weeks, tonight);

    await tap('Done');

    expect(TestBed.inject(BlockSheets).showing()).toBeNull();
    expect((await stored(tonight)).status).toBe('DONE');
    await undo();
    expect((await stored(tonight)).status).toBe('OPEN');
  });

  it('offers a missed block the first free moment, and moves it only after a tap', async () => {
    await open(weeks, missed);

    expect(texts('.state')).toEqual(['Missed']);
    expect(texts('.moments .first')).toEqual(['Friday 20:30, first free moment, costs free time']);
    expect(await stored(missed)).toEqual({ status: 'OPEN', day: '2026-05-11', start: '18:00' });

    await tap('Friday 20:30');

    expect(await stored(missed)).toEqual({ status: 'OPEN', day: '2026-05-15', start: '20:30' });
    expect(toast().what).toBe('Moved — Piano, Friday 20:30');
    await undo();
    expect(await stored(missed)).toEqual({ status: 'OPEN', day: '2026-05-11', start: '18:00' });
  });

  it('says that a missed block lapses when no free moment is left, on Sunday too', async () => {
    now = new Date('2026-05-17T10:01:00');
    await open(weeks, missed);

    expect(texts('.moments button')).toEqual([]);
    expect(texts('.note')[0]).toBe('No free moment is left this week, so this block lapses.');
    expect(texts('option')).toEqual(['Sun 17']);
  });

  it('offers nothing for a topic whose blocks lapse, and you can still pick a moment', async () => {
    const block = aBlock(chores, { day: '2026-05-11' });
    await open(someWeeks({ topics, allowedMoments, blocks: [block] }), block);

    expect(texts('.moments button')).toEqual([]);
    expect(texts('.note')[0]).toBe('Blocks of this topic lapse, so no moment is offered.');

    await fill('select', '2026-05-14');
    await fill('input[type=time]', '19:15');
    await tap('Move');

    expect(await stored(block)).toEqual({ status: 'OPEN', day: '2026-05-14', start: '19:15' });
  });

  it('says why it cannot go to the moment you picked, until you pick another', async () => {
    await open(weeks, tonight);

    await tap('Move');
    expect(texts('.refused')).toEqual(['The block is there already.']);

    await fill('input[type=time]', '11:00');
    expect(texts('.refused')).toEqual([]);
    await tap('Move');
    expect(texts('.refused')).toEqual(['That moment is over.']);
    expect(await stored(tonight)).toEqual({ status: 'OPEN', day: '2026-05-13', start: '18:00' });
  });

  it('keeps what you picked when the week is fetched again', async () => {
    await open(weeks, tonight);
    await fill('select', '2026-05-16');
    await fill('input[type=time]', '09:45');

    await TestBed.inject(LocalStore).replaceFocusWeeks({ ...weeks });
    await TestBed.inject(SyncService).recordFocusChange({
      change: aChange({ blockId: missed.id }),
      topic: 'Piano',
      day: missed.day,
    });
    await settle();

    expect(element().querySelector('select')?.value).toBe('2026-05-16');
    expect(element().querySelector<HTMLInputElement>('input[type=time]')?.value).toBe('09:45');
  });

  it('skips a block for a reason, and the offer moves it with one tap', async () => {
    await open(weeks, tonight);

    await tap('Family');

    expect((await stored(tonight)).status).toBe('NOT_DONE FAMILY');
    expect(toast().what).toBe(
      'Not done — Piano. First free moment: Friday 20:30, which costs free time.',
    );

    toast().offer?.take();
    // At once, so that a second tap has nothing left to hit.
    expect(TestBed.inject(Toasts).showing()).toBeNull();
    await settle();

    expect(await stored(tonight)).toEqual({ status: 'OPEN', day: '2026-05-15', start: '20:30' });
    await undo();
    expect((await stored(tonight)).status).toBe('NOT_DONE FAMILY');
  });

  it('undoes a skip', async () => {
    await open(weeks, tonight);

    await tap('No reason');
    expect((await stored(tonight)).status).toBe('NOT_DONE');
    await undo();

    expect((await stored(tonight)).status).toBe('OPEN');
  });

  it('makes no offer after a skip when the topic lapses or the week has no free moment', async () => {
    const chore = aBlock(chores);
    await open(someWeeks({ topics, allowedMoments, blocks: [chore] }), chore);
    await tap('Family');
    expect(toast().what).toBe('Not done — Chores');
    expect(toast().offer).toBeUndefined();

    await open({ ...weeks, allowedMoments: [] }, tonight);
    await tap('Family');
    expect(toast().what).toBe('Not done — Piano. No free moment is left this week.');
    expect(toast().offer).toBeUndefined();
  });

  it.each(['DONE', 'NOT_DONE'] as const)('opens a block that is %s again', async (status) => {
    const changes = [aChange({ blockId: tonight.id, status, dateTime: '2026-05-13T23:00:00Z' })];
    await open({ ...weeks, changes }, tonight);
    expect(button('Done')).toBeUndefined();
    expect(texts('app-not-done-reasons button')).toEqual([]);

    await tap('Open again');

    expect((await stored(tonight)).status).toBe('OPEN');
    await undo();
    expect((await stored(tonight)).status).toBe(status);
  });

  it('still offers a new moment to a block that is not done, with its reason', async () => {
    const changes = [aChange({ blockId: tonight.id, status: 'NOT_DONE', reason: 'FAMILY' })];
    await open({ ...weeks, changes }, tonight);

    expect(texts('.state')).toEqual(['Not done: family']);
    expect(texts('.moments .first')).toHaveLength(1);
  });

  it('does not offer to move a block that is done', async () => {
    await open({ ...weeks, changes: [aChange({ blockId: tonight.id })] }, tonight);

    expect(texts('h3')).toEqual([]);
  });

  it('says so when the block is gone', async () => {
    await open(someWeeks({ topics }), tonight);

    expect(texts('h2')).toEqual(['This block is gone']);
  });

  it('closes on Escape', async () => {
    await open(weeks, tonight);

    TestBed.inject(Overlays).escape();

    expect(TestBed.inject(BlockSheets).showing()).toBeNull();
  });
});
