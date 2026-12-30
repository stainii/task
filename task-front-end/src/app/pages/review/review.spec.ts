import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../../clock';
import { FocusBlock, FocusWeeks } from '../../domain/focus';
import { outcomeAfter } from '../../domain/focus-changes';
import { aBlock, aChange, anAllowedMoment, aTopic, someWeeks } from '../../domain/focus.mother';
import { LocalStore } from '../../store/local-store';
import { AuthService } from '../../sync/auth';
import { FocusApi } from '../../sync/focus-api';
import { SyncApi } from '../../sync/sync-api';
import { SyncService } from '../../sync/sync';
import { flush, radio } from '../../testing';
import { BlockActs } from '../../ui/block-acts';
import { BlockSheets } from '../../ui/block-sheets';
import { Review } from './review';

/**
 * The review over the real store and the real queue, without a connection. So everything these tests do works
 * offline.
 */

let now: Date;
let fixture: ComponentFixture<Review>;

/** 13 May 2026 is a Wednesday. */
function at(time: string, day = '2026-05-13'): Date {
  return new Date(`${day}T${time}:00`);
}

async function open(weeks: FocusWeeks | null): Promise<void> {
  if (weeks !== null) {
    await TestBed.inject(LocalStore).replaceFocusWeeks(weeks);
  }
  fixture = TestBed.createComponent(Review);
  await settle();
}

/** An act goes through several writes to the store. */
async function settle(): Promise<void> {
  for (let pass = 0; pass < 50; pass++) {
    await flush();
    await fixture.whenStable();
  }
}

async function moveTo(moment: Date): Promise<void> {
  now = moment;
  vi.advanceTimersByTime(5_000);
  await settle();
}

function element(): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function texts(selector: string, within: Element = element()): string[] {
  return [...within.querySelectorAll(selector)].map((node) =>
    [...node.childNodes]
      // Angular leaves comments behind.
      .filter((child) => child.nodeType !== Node.COMMENT_NODE)
      .map((child) => child.textContent?.trim() ?? '')
      .filter((words) => words !== '')
      .join(', '),
  );
}

function card(topic: string): Element {
  const found = [...element().querySelectorAll('.card')].find(
    (node) => node.querySelector('h3')?.textContent === topic,
  );
  if (found === undefined) {
    throw new Error(`There is no card ${topic}.`);
  }
  return found;
}

function button(name: string, within: Element): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find((node) =>
    node.textContent?.trim().startsWith(name),
  );
  if (found === undefined) {
    throw new Error(`There is no button ${name}.`);
  }
  return found;
}

async function tap(name: string, within: Element = element()): Promise<void> {
  button(name, within).click();
  await settle();
}

async function outcomeOf(block: FocusBlock) {
  const weeks = await TestBed.inject(LocalStore).focusWeeks();
  return outcomeAfter((weeks?.changes ?? []).filter((change) => change.blockId === block.id));
}

describe('the evening review', () => {
  const piano = aTopic({ name: 'Piano', whenMissed: 'RESCHEDULE' });
  const running = aTopic({ name: 'Running', whenMissed: 'LAPSE' });
  const evening = aBlock(piano);
  const morning = aBlock(running, { start: '07:15', minutes: 45 });
  const weeks = someWeeks({
    topics: [piano, running],
    allowedMoments: [
      anAllowedMoment({ weekday: 'SATURDAY', start: '10:00', costsFreeTime: true }),
      anAllowedMoment({ weekday: 'FRIDAY', start: '20:30' }),
    ],
    blocks: [evening, morning, aBlock(piano, { start: '20:30' })],
  });

  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    // The interval alone: the fake IndexedDB needs the other timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    now = at('21:00');
    radio(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NOW, useValue: () => now },
        { provide: AuthService, useValue: { token: () => Promise.resolve({ kind: 'unknown' }) } },
        { provide: SyncApi, useValue: {} },
        {
          provide: FocusApi,
          useValue: { weeks: () => Promise.reject(new Error('no server here')) },
        },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(async () => {
    fixture.destroy();
    await TestBed.inject(SyncService).stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows a card for each open block of today that is over', async () => {
    await open(weeks);

    expect(texts('h2')).toEqual(['Review of Wednesday 13 May']);
    expect(texts('.card h3')).toEqual(['Running', 'Piano']);
    expect(texts('.card > .note')).toEqual(['07:15 · 45 min', '18:00 · 1 h']);
  });

  it('offers a move with the first free moment on top, and not for a topic whose blocks lapse', async () => {
    await open(weeks);

    expect(texts('h4', card('Piano'))).toEqual(['Move to', 'Not done']);
    expect(texts('li button', card('Piano'))).toEqual([
      'Friday 20:30, first free moment',
      'Saturday 10:00, costs free time',
    ]);
    expect(texts('h4', card('Running'))).toEqual(['Not done']);
  });

  it('ticks off, moves and skips, and closes with the last card', async () => {
    const third = aBlock(running, { start: '12:00' });
    await open({ ...weeks, blocks: [...weeks.blocks, third] });

    await tap('Done after all', card('Running'));
    expect(await outcomeOf(morning)).toMatchObject({ status: 'DONE' });
    expect(texts('.card h3')).toEqual(['Running', 'Piano']);

    await tap('Friday 20:30', card('Piano'));
    expect(await outcomeOf(evening)).toMatchObject({
      status: 'OPEN',
      day: '2026-05-15',
      start: '20:30',
    });
    expect(navigate).not.toHaveBeenCalled();

    await tap('Family', card('Running'));
    expect(await outcomeOf(third)).toMatchObject({ status: 'NOT_DONE', reason: 'FAMILY' });
    expect(texts('.card')).toEqual([]);
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/focus', { replaceUrl: true });
    expect(TestBed.inject(SyncService).queued()).toBe(3);
  });

  it('needs no reason for a block that is not done', async () => {
    await open(weeks);

    await tap('No reason', card('Running'));

    expect(await outcomeOf(morning)).toMatchObject({ status: 'NOT_DONE', reason: null });
  });

  it('counts a double tap once', async () => {
    await open(weeks);

    button('Done after all', card('Running')).click();
    await tap('Done after all', card('Running'));

    expect(TestBed.inject(SyncService).queued()).toBe(1);
  });

  it('opens the block sheet for another moment, and drops the card when the block is moved there', async () => {
    await open(someWeeks({ topics: [piano], blocks: [evening] }));
    expect(texts('.card .note')).toContain('No free moment is left this week.');

    await tap('Another day or time');
    expect(TestBed.inject(BlockSheets).showing()).toBe(evening.id);

    const target = { block: evening, topic: piano, status: 'OPEN', reason: null } as const;
    await TestBed.inject(BlockActs).move(
      { ...target, replaces: null, moved: false, swappedWith: null, hidden: false, changes: [] },
      { day: '2026-05-16', start: '11:00' },
    );
    await settle();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('can be closed before the last card', async () => {
    await open(weeks);

    await tap('Close');

    expect(navigate).toHaveBeenCalledExactlyOnceWith('/focus', { replaceUrl: true });
    expect(TestBed.inject(SyncService).queued()).toBe(0);
  });

  it('keeps last evening until the next review, and can still move a block then', async () => {
    now = at('23:59');
    await open(weeks);

    await moveTo(at('08:00', '2026-05-14'));

    expect(texts('h2')).toEqual(['Review of Wednesday 13 May']);
    expect(texts('.card h3')).toEqual(['Running', 'Piano']);
    await tap('Friday 20:30', card('Piano'));
    expect(await outcomeOf(evening)).toMatchObject({ day: '2026-05-15', start: '20:30' });
  });

  it('stays open when the next evening starts with nothing to ask', async () => {
    now = at('20:59', '2026-05-14');
    await open(weeks);
    expect(texts('.card h3')).toEqual(['Running', 'Piano']);

    await moveTo(at('21:00', '2026-05-14'));

    expect(texts('.note')).toEqual(['Nothing is left to review.']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('says on a Monday that the week of the last review is over', async () => {
    now = at('08:00', '2026-05-18');
    await open(someWeeks({ topics: [piano], blocks: [aBlock(piano, { day: '2026-05-17' })] }));

    expect(texts('.card')).toEqual([]);
    expect(texts('.note')[0]).toContain('The week of the last review is over');
  });

  it('says that nothing is left, and stays open', async () => {
    const changes = [evening, morning].map(({ id }) => aChange({ blockId: id }));
    await open({ ...weeks, changes });

    expect(texts('.note')).toEqual(['Nothing is left to review.']);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not claim that nothing is left before the week is on this device', async () => {
    await open(null);

    expect(texts('.note')[0]).toContain('not on this device yet');
  });
});
