import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../../clock';
import { FocusWeeks } from '../../domain/focus';
import {
  aBlock,
  aBlockWithoutTime,
  aChange,
  aQueuedChange,
  aTopic,
  someFixedHours,
  someWeeks,
} from '../../domain/focus.mother';
import { LocalStore } from '../../store/local-store';
import { AuthService } from '../../sync/auth';
import { FocusApi } from '../../sync/focus-api';
import { SyncApi } from '../../sync/sync-api';
import { SyncService } from '../../sync/sync';
import { radio } from '../../testing';
import { BlockSheets } from '../../ui/block-sheets';
import { Week } from './week';

/** The screen over the real store, without a connection. Whether it fits is the end-to-end suite's. */

let now: Date;
let fixture: ComponentFixture<Week>;
let fetches: number;

async function render(weeks: FocusWeeks | null): Promise<void> {
  if (weeks !== null) {
    await TestBed.inject(LocalStore).replaceFocusWeeks(weeks);
  }
  fixture = TestBed.createComponent(Week);
  await fixture.whenStable();
}

function element(): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/** Everything a screen reader reads in each match: hidden words count, and `aria-hidden` ones do not. */
function spoken(selector: string): string[] {
  return [...element().querySelectorAll(selector)].map((node) => {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[aria-hidden=true]').forEach((hidden) => hidden.remove());
    return wordsOf(copy);
  });
}

/** What each match shows to someone who looks at it. */
function shown(selector: string): string[] {
  return [...element().querySelectorAll(selector)].map((node) => {
    const copy = node.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.visually-hidden').forEach((hidden) => hidden.remove());
    return wordsOf(copy);
  });
}

function wordsOf(node: Node): string {
  return (node.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function toggle(): HTMLButtonElement | null {
  return element().querySelector<HTMLButtonElement>('button[aria-expanded]');
}

describe('the Week screen', () => {
  const piano = aTopic({ name: 'Piano' });
  const running = aTopic({ name: 'Running' });
  const topics = [piano, running];

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    // The interval alone: the fake IndexedDB needs the other timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    // A Wednesday.
    now = new Date('2026-05-13T12:00:00');
    radio(false);
    fetches = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NOW, useValue: () => now },
        { provide: AuthService, useValue: { token: () => Promise.resolve({ kind: 'unknown' }) } },
        { provide: SyncApi, useValue: {} },
        {
          provide: FocusApi,
          useValue: {
            weeks: () => {
              fetches++;
              return Promise.reject(new Error('no server here'));
            },
          },
        },
      ],
    });
  });

  afterEach(async () => {
    fixture.destroy();
    await TestBed.inject(SyncService).stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps the blocks of a removed topic, and hides one without blocks', async () => {
    const gone = { active: false, removed: true };
    const choir = aTopic({ name: 'Choir', ...gone });
    await render(
      someWeeks({
        topics: [piano, choir, aTopic({ name: 'Chess', ...gone })],
        blocks: [aBlock(choir, { day: '2026-05-11' })],
      }),
    );

    expect(spoken('[role=rowheader]')).toEqual(['Piano no blocks', 'Choir 0 of 1, removed']);
  });

  it('leads to the base week, also when there is none yet', async () => {
    await render(someWeeks());

    expect(element().querySelector('a')?.getAttribute('href')).toBe('/week/base');
  });

  it('shows a check, a dash, or the planned time or label, each with words to hear', async () => {
    const done = aBlock(piano, { day: '2026-05-11', start: '18:00' });
    await render(
      someWeeks({
        topics: [piano],
        blocks: [
          done,
          aBlock(piano, { day: '2026-05-12', start: '19:30' }),
          aBlock(piano, { day: '2026-05-13', start: '07:15' }),
          aBlockWithoutTime(piano, 'Sunday morning', { day: '2026-05-17' }),
        ],
        changes: [aChange({ blockId: done.id })],
      }),
    );

    const cells = '[role=cell]';
    expect(spoken(cells)).toEqual([
      'Done, 18:00',
      'Missed, 19:30',
      'Planned, 07:15',
      '',
      '',
      '',
      'Planned, Sunday morning',
    ]);
    expect(shown(cells)).toEqual(['', '–', '07:15', '', '', '', 'Sunday morning']);
    expect(element().querySelectorAll('[role=cell] svg')).toHaveLength(1);
  });

  it('names the days, marks today, and has a count per topic and for the whole week', async () => {
    const done = aBlock(piano, { day: '2026-05-11' });
    await render(
      someWeeks({
        topics,
        blocks: [done, aBlock(piano), aBlock(running)],
        changes: [aChange({ blockId: done.id })],
      }),
    );

    expect(spoken('h2')).toEqual(['1 of 3 blocks done']);
    expect(spoken('[role=rowheader]')).toEqual(['Piano 1 of 2', 'Running 0 of 1']);
    expect(spoken('[role=columnheader]')).toEqual([
      'Topic',
      'Mon 11',
      'Tue 12',
      'Wed 13',
      'Thu 14',
      'Fri 15',
      'Sat 16',
      'Sun 17',
    ]);
    expect(spoken('[role=columnheader][aria-current=date]')).toEqual(['Wed 13']);
  });

  it('shows both blocks of one topic on one day', async () => {
    await render(
      someWeeks({
        topics: [piano],
        blocks: [aBlock(piano, { start: '20:00' }), aBlock(piano, { start: '07:15' })],
      }),
    );

    expect(shown('[role=cell]:nth-of-type(4) li')).toEqual(['07:15', '20:00']);
  });

  it('says that a topic is paused, and still shows the blocks it has this week', async () => {
    const choir = aTopic({ name: 'Choir', active: false });
    const drawing = aTopic({ name: 'Drawing', active: false });
    await render(
      someWeeks({
        topics: [choir, drawing, piano],
        blocks: [aBlock(choir, { day: '2026-05-11' })],
      }),
    );

    expect(spoken('[role=rowheader]')).toEqual([
      'Choir 0 of 1, paused',
      'Drawing paused',
      'Piano no blocks',
    ]);
    expect(spoken('[role=cell] li')).toEqual(['Missed, 18:00']);
  });

  it('shows a block that is not done with a dash, and a moved one on its new day', async () => {
    const skipped = aBlock(piano, { day: '2026-05-14' });
    const moved = aBlock(piano, { day: '2026-05-11' });
    await render(
      someWeeks({
        topics: [piano],
        blocks: [skipped, moved],
        changes: [
          aChange({ blockId: skipped.id, status: 'NOT_DONE', reason: 'FAMILY' }),
          aChange({ blockId: moved.id, status: null, day: '2026-05-16', start: '10:00' }),
        ],
      }),
    );

    expect(spoken('[role=cell]')).toEqual([
      '',
      '',
      '',
      'Not done, 18:00',
      '',
      'Planned, 10:00',
      '',
    ]);
    expect(shown('[role=cell]')).toEqual(['', '', '', '–', '', '10:00', '']);
    expect(spoken('h2')).toEqual(['0 of 2 blocks done']);
  });

  it('counts a replaced block as done, with a check of its own', async () => {
    const replaced = aBlock(piano, { day: '2026-05-14' });
    const other = aBlock(piano, { day: '2026-05-11' });
    const changes = [aChange({ blockId: other.id, replaces: replaced.id })];
    await render(someWeeks({ topics: [piano], blocks: [replaced, other], changes }));

    expect(spoken('[role=cell] .block.replaced')).toEqual(['Replaced, 18:00']);
    expect(element().querySelectorAll('[role=cell] app-glyph')).toHaveLength(2);
    expect(spoken('h2')).toEqual(['2 of 2 blocks done']);
  });

  it('opens the sheet from the grid and from the hour schedule', async () => {
    const block = aBlock(piano);
    const sheets = TestBed.inject(BlockSheets);
    await render(someWeeks({ topics: [piano], blocks: [block] }));

    element().querySelector<HTMLButtonElement>('[role=cell] button')?.click();
    expect(sheets.showing()).toBe(block.id);

    sheets.close();
    toggle()?.click();
    await fixture.whenStable();
    element().querySelector<HTMLButtonElement>('.schedule button')?.click();
    expect(sheets.showing()).toBe(block.id);
  });

  it('shows a tick that still waits to be sent', async () => {
    const block = aBlock(piano);
    await render(someWeeks({ topics: [piano], blocks: [block] }));

    await TestBed.inject(SyncService).recordFocusChange(
      aQueuedChange({ change: aChange({ blockId: block.id }) }),
    );

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(spoken('[role=cell] li')).toEqual(['Done, 18:00']);
    });
  });

  it('calls a block missed at midnight, without a tap', async () => {
    await render(someWeeks({ topics: [piano], blocks: [aBlock(piano)] }));
    expect(spoken('[role=cell] li')).toEqual(['Planned, 18:00']);

    now = new Date('2026-05-14T00:00:00');
    vi.advanceTimersByTime(5_000);
    await fixture.whenStable();

    expect(spoken('[role=cell] li')).toEqual(['Missed, 18:00']);
  });

  it('opens the hour schedule with the button, closes it again, and starts closed', async () => {
    const done = aBlock(piano, { start: '18:00' });
    await render(
      someWeeks({
        topics,
        blocks: [
          done,
          aBlockWithoutTime(running, 'After lunch'),
          aBlock(running, { start: '07:15', minutes: 90 }),
        ],
        fixedHours: [someFixedHours({ from: '09:00', to: '17:30', name: 'Work' })],
        changes: [aChange({ blockId: done.id })],
      }),
    );
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false');
    expect(spoken('.schedule')).toEqual([]);

    toggle()?.click();
    await fixture.whenStable();

    expect(toggle()?.getAttribute('aria-expanded')).toBe('true');
    expect(spoken('.schedule h3')[2]).toBe('Wed 13');
    expect(spoken('.schedule li')).toEqual([
      'Running: Planned, After lunch, 1 h',
      'Running: Planned, 07:15, 1 h 30 min',
      'Work, 09:00–17:30',
      'Piano: Done, 18:00, 1 h',
    ]);

    toggle()?.click();
    await fixture.whenStable();

    expect(spoken('.schedule')).toEqual([]);
  });

  it.each([
    ['before the first visit', null, 'not on this device yet'],
    [
      'when what it holds is too old',
      someWeeks({ monday: '2026-04-27', topics }),
      'not on this device yet',
    ],
    ['when there is no base week', someWeeks(), 'There is no base week yet.'],
  ])('says why there is no week %s', async (_, weeks, words) => {
    await render(weeks);

    expect(spoken('.nothing')[0]).toContain(words);
    expect(spoken('h2')).toEqual([]);
    expect(toggle()).toBeNull();
  });

  it('fetches every minute while it is on screen', async () => {
    radio(true);
    await render(someWeeks({ topics }));
    expect(fetches).toBe(1);

    vi.advanceTimersByTime(60_000);
    expect(fetches).toBe(2);
  });

  it('hatches a day off, and leaves out its fixed hours and what was left undone', async () => {
    const done = aBlock(piano, { day: '2026-05-12' });
    await render(
      someWeeks({
        topics,
        blocks: [done, aBlock(running, { day: '2026-05-12' }), aBlock(piano)],
        fixedHours: [someFixedHours({ weekday: 'TUESDAY' })],
        daysOff: [{ day: '2026-05-12', since: '2026-05-11T12:00:00Z' }],
        changes: [aChange({ blockId: done.id })],
      }),
    );

    expect(spoken('h2')).toEqual(['1 of 2 blocks done']);
    expect(spoken('[role=columnheader].off')).toEqual(['Tue 12 day off']);
    // One in the row of each topic.
    expect(spoken('.cell.off')).toEqual(['Done, 18:00', '']);

    toggle()?.click();
    await fixture.whenStable();
    expect(spoken('.schedule h3')[1]).toBe('Tue 12 day off');
    expect(element().querySelectorAll('.schedule .hours.off')).toHaveLength(1);
    expect(spoken('.schedule .fixed')).toEqual([]);
  });
});
