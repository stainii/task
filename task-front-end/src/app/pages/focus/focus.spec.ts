import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../../clock';
import { blocksNow, FocusBlock, FocusWeeks, NO_LINKS } from '../../domain/focus';
import {
  aBlock,
  aBlockWithoutTime,
  aChange,
  aDefinition,
  aQueuedChange,
  anAllowedMoment,
  aTopic,
  someFixedHours,
  someWeeks,
} from '../../domain/focus.mother';
import { Task } from '../../domain/task';
import { aTask } from '../../domain/task.mother';
import { LocalStore } from '../../store/local-store';
import { FocusApi } from '../../sync/focus-api';
import { FocusOutbox } from '../../sync/focus-outbox';
import { AuthService } from '../../sync/auth';
import { SyncApi } from '../../sync/sync-api';
import { SyncService } from '../../sync/sync';
import { flush, radio } from '../../testing';
import { BlockSheets } from '../../ui/block-sheets';
import { Toast, Toasts } from '../../ui/toasts';
import { Focus } from './focus';

/**
 * The screen over the real store and the real sync, without a connection. So everything these tests see
 * on screen is there offline.
 */

let now: Date;
let fixture: ComponentFixture<Focus>;
let fetches: number;

/** What the server answers, or null when there is none. */
let served: FocusWeeks | null;

function turn(day: string, since: Date | null): Promise<void> {
  if (served === null) {
    return Promise.reject(new Error('no server here'));
  }
  const others = served.daysOff.filter((off) => off.day !== day);
  served = {
    ...served,
    daysOff: since === null ? others : [...others, { day, since: since.toISOString() }],
  };
  return Promise.resolve();
}

/** 13 May 2026 is a Wednesday. */
function at(time: string, day = '2026-05-13'): Date {
  return new Date(`${day}T${time}:00`);
}

async function render(weeks: FocusWeeks | null, tasks: readonly Task[] = []): Promise<void> {
  const store = TestBed.inject(LocalStore);
  if (weeks !== null) {
    await store.replaceFocusWeeks(weeks);
  }
  await store.receivePatches(tasks.flatMap((task) => task.history));
  fixture = TestBed.createComponent(Focus);
  await fixture.whenStable();
}

async function moveTo(moment: Date): Promise<void> {
  now = moment;
  vi.advanceTimersByTime(5_000);
  await fixture.whenStable();
}

async function pick(day: string): Promise<void> {
  const button = [...element().querySelectorAll<HTMLButtonElement>('.days button')].find((found) =>
    found.textContent?.includes(day),
  );
  button?.click();
  await fixture.whenStable();
}

/** Taps the button with this accessible name, and waits for what follows. */
async function tap(name: string): Promise<void> {
  button(name)?.click();
  await settle();
}

function button(name: string): HTMLButtonElement | null {
  return element().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
}

async function undo(): Promise<void> {
  offer().undo();
  await settle();
}

function offer(): Extract<Toast, { kind: 'undoable' }> {
  const toast = TestBed.inject(Toasts).showing();
  if (toast?.kind !== 'undoable') {
    throw new Error('There is no undo on screen.');
  }
  return toast;
}

/** A tap goes through several writes to the store before the screen reads it again. */
async function settle(): Promise<void> {
  for (let pass = 0; pass < 50; pass++) {
    await flush();
    await fixture.whenStable();
  }
}

function element(): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/** The words of each match, with a space between two elements, as the screen shows them. */
function texts(selector: string): string[] {
  return [...element().querySelectorAll(selector)].map((node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const words: string[] = [];
    while (walker.nextNode()) {
      words.push(walker.currentNode.textContent ?? '');
    }
    return words.join(' ').replace(/\s+/g, ' ').trim();
  });
}

describe('the Focus screen', () => {
  const piano = aTopic({ name: 'Piano', shows: 'CONTEXT', context: 'Piano' });
  const running = aTopic({ name: 'Running' });
  const topics = [piano, running];

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    // The interval alone: the fake IndexedDB needs the other timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    now = at('12:00');
    radio(false);
    fetches = 0;
    served = null;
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
              return served === null
                ? Promise.reject(new Error('no server here'))
                : Promise.resolve(served);
            },
            turnDayOff: (day: string, since: Date) => turn(day, since),
            turnDayOn: (day: string) => turn(day, null),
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

  it('shows today in order, with the now line between what began and what did not', async () => {
    await render(
      someWeeks({
        topics,
        blocks: [
          aBlock(piano, { start: '20:00', minutes: 90 }),
          aBlock(running, { start: '07:15', minutes: 45 }),
        ],
        fixedHours: [someFixedHours({ from: '09:00', to: '17:30', name: 'Work' })],
      }),
    );

    expect(texts('h2')).toEqual(['Wednesday 13 May']);
    expect(texts('.line > li')).toEqual([
      '07:15 Running 45 min Done',
      '09:00–17:30 Work',
      'Now, 12:00',
      '20:00 Piano 1 h 30 min Done',
    ]);
  });

  it.each([
    ['first', '06:00', 0],
    ['last', '22:00', 1],
  ])('puts the now line %s at %s', async (_, time, index) => {
    now = at(time);
    await render(someWeeks({ topics, blocks: [aBlock(running, { start: '07:15' })] }));

    expect(texts('.line > li')[index]).toBe(`Now, ${time}`);
  });

  it('opens a block when it starts and closes it when its time is up, without a tap', async () => {
    now = at('17:59');
    await render(someWeeks({ topics, blocks: [aBlock(piano, { start: '18:00', minutes: 60 })] }));
    expect(texts('.block.running')).toEqual([]);

    await moveTo(at('18:00'));
    expect(texts('.block.running h3')).toEqual(['Piano']);

    await moveTo(at('18:45'));
    expect(texts('.left')).toEqual(['15 min left']);
    expect(element().querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('75');

    await moveTo(at('19:00'));
    expect(texts('.block.running')).toEqual([]);
  });

  it('shows the first three tasks of the running block, and how many follow', async () => {
    now = at('18:10');
    const inContext = (name: string, dueDate: string | null) =>
      aTask({ name, dueDate, context: 'piano' });
    await render(someWeeks({ topics, blocks: [aBlock(piano)] }), [
      inContext('Undated', null),
      inContext('Today', '2026-05-13'),
      inContext('Overdue', '2026-05-12'),
      inContext('Next week', '2026-05-20'),
      aTask({ name: 'Bins', context: 'House', dueDate: '2026-05-01' }),
    ]);

    expect(texts('.tasks li')).toEqual([
      'Overdue 1 day overdue',
      'Today today',
      'Next week in 7 days',
    ]);
    expect(texts('.more')).toEqual(['and 1 more']);
  });

  it('says so when the running block has no open tasks, unless its topic shows none', async () => {
    now = at('18:10');
    await render(someWeeks({ topics, blocks: [aBlock(piano), aBlock(running)] }));

    expect(texts('.block.running h3')).toEqual(['Piano', 'Running']);
    expect(texts('.more')).toEqual(['No open tasks for this block.']);
  });

  it('shows the label of a block without a time', async () => {
    await render(
      someWeeks({ topics, blocks: [aBlockWithoutTime(running, 'Wednesday afternoon')] }),
    );

    expect(texts('.block')).toEqual(['Running Wednesday afternoon · 1 h Done']);
    expect(texts('.block .time')).toEqual([]);
  });

  it('shows another day of this week without a now line or a running block', async () => {
    await render(
      someWeeks({
        topics,
        blocks: [aBlock(piano, { day: '2026-05-15', start: '12:00' }), aBlock(running)],
      }),
    );

    await pick('Fri');

    expect(texts('h2')).toEqual(['Friday 15 May']);
    expect(texts('.line > li')).toEqual(['12:00 Piano 1 h Done']);
    expect(texts('.block.running')).toEqual([]);
    expect(texts('[aria-pressed=true]')).toEqual(['Fri 15']);
    expect(texts('[aria-current=date]')).toEqual(['Wed 13']);
  });

  it('says that a day has no blocks, and still shows its fixed hours', async () => {
    await render(
      someWeeks({
        topics,
        blocks: [aBlock(piano, { day: '2026-05-14' })],
        fixedHours: [someFixedHours()],
      }),
    );

    expect(texts('.nothing')).toEqual(['No focus blocks this day.']);
    expect(texts('.line > li')).toEqual(['09:00–17:00 Work', 'Now, 12:00']);
  });

  it('moves on to the next day at midnight', async () => {
    now = at('23:59');
    await render(
      someWeeks({ topics, blocks: [aBlock(running, { day: '2026-05-14', start: '07:15' })] }),
    );

    await moveTo(at('00:00', '2026-05-14'));

    expect(texts('h2')).toEqual(['Thursday 14 May']);
    expect(texts('.block h3')).toEqual(['Running']);
  });

  it.each([
    ['before the first visit', null],
    ['when what it holds is too old', someWeeks({ monday: '2026-04-27', topics })],
  ])('does not claim that the week is empty %s', async (_, weeks) => {
    await render(weeks);

    expect(texts('.nothing')[0]).toContain('not on this device yet');
  });

  it('says that there is no base week', async () => {
    await render(someWeeks());

    expect(texts('.nothing')).toEqual(['There is no base week yet.']);
  });

  it('shows a banner from 21:00 while blocks of today are open, on every day of the week', async () => {
    now = at('20:59');
    await render(
      someWeeks({ topics, blocks: [aBlock(piano), aBlock(running, { start: '07:15' })] }),
    );
    expect(texts('.review')).toEqual([]);

    await moveTo(at('21:00'));
    expect(texts('.review')).toEqual(['2 blocks of today are still open Review']);
    expect(element().querySelector('.review')?.getAttribute('href')).toBe('/focus/review');

    await tap('Done: Piano');
    await pick('Mon');
    expect(texts('.review')).toEqual(['1 block of today is still open Review']);

    await pick('Wed');
    await tap('Done: Running');
    expect(texts('.review')).toEqual([]);
  });

  it('shows no banner for a block that ends after 21:00', async () => {
    now = at('22:00');
    await render(someWeeks({ topics, blocks: [aBlock(piano, { start: '20:30' })] }));

    expect(texts('.review')).toEqual([]);
  });

  it('calls an unanswered block missed the next day, and it can still be ticked off', async () => {
    now = at('21:00');
    await render(someWeeks({ topics, blocks: [aBlock(piano)] }));

    await moveTo(at('00:00', '2026-05-14'));
    expect(texts('.review')).toEqual([]);
    await pick('Wed');
    expect(texts('.block')).toEqual(['18:00 Piano 1 h · missed Done']);

    await tap('Done: Piano');
    expect(texts('.block.done')).toEqual(['18:00 Piano 1 h Done']);
  });

  describe('ticking off a block', () => {
    const block = aBlock(piano);
    const weeks = someWeeks({
      topics,
      blocks: [block, aBlock(piano, { day: '2026-05-11' }), aBlock(running, { start: '07:15' })],
    });

    it('takes one tap without a connection, and undo restores it', async () => {
      await render(weeks);
      expect(texts('.counts li')).toEqual(['Piano 0 of 2', 'Running 0 of 1']);

      await tap('Done: Piano');

      expect(texts('.block.done')).toEqual(['18:00 Piano 1 h Done']);
      expect(button('Done: Piano')).toBeNull();
      expect(texts('.counts li')).toEqual(['Piano 1 of 2', 'Running 0 of 1']);
      expect(offer().what).toBe('Done — Piano');
      expect(TestBed.inject(SyncService).queued()).toBe(1);

      await undo();

      expect(texts('.block.done')).toEqual([]);
      expect(texts('.counts li')).toEqual(['Piano 0 of 2', 'Running 0 of 1']);
      expect(TestBed.inject(Toasts).showing()).toBeNull();
      expect(TestBed.inject(SyncService).queued()).toBe(2);
    });

    it('counts a double tap once, so one undo is enough', async () => {
      await render(weeks);

      button('Done: Piano')?.click();
      await tap('Done: Piano');
      await undo();

      expect(texts('.block.done')).toEqual([]);
    });

    it('works for a block of a day that is over', async () => {
      await render(weeks);
      await pick('Mon');

      await tap('Done: Piano');

      expect(texts('.block.done h3')).toEqual(['Piano']);
      expect(texts('.counts li')[0]).toBe('Piano 1 of 2');
    });

    it('closes a running block and completes none of its tasks', async () => {
      now = at('18:10');
      const scales = aTask({ name: 'Scales', context: 'Piano' });
      await render(weeks, [scales]);
      expect(texts('.block.running h3')).toEqual(['Piano']);

      await tap('Done: Piano');

      expect(texts('.block.running')).toEqual([]);
      expect((await TestBed.inject(LocalStore).task(scales.id))?.status).toBe('OPEN');
    });
  });

  it('opens the sheet of the block that was tapped', async () => {
    const block = aBlock(piano);
    await render(someWeeks({ topics, blocks: [aBlock(running, { start: '07:15' }), block] }));

    element().querySelectorAll<HTMLButtonElement>('.block .open')[1].click();

    expect(TestBed.inject(BlockSheets).showing()).toBe(block.id);
  });

  it('shows a moved block on its new day, and says what became of the others', async () => {
    const moved = aBlockWithoutTime(piano, 'Monday morning', { day: '2026-05-11' });
    const skipped = aBlock(running, { start: '07:15' });
    const missed = aBlock(running, { day: '2026-05-12' });
    await render(
      someWeeks({
        topics,
        blocks: [moved, skipped, missed],
        changes: [
          aChange({ blockId: moved.id, status: null, day: '2026-05-13', start: '20:30' }),
          aChange({ blockId: skipped.id, status: 'NOT_DONE', reason: 'NOT_IN_THE_MOOD' }),
        ],
      }),
    );

    expect(texts('.block')).toEqual([
      '07:15 Running 1 h · not in the mood Not done',
      '20:30 Piano 1 h · moved Done',
    ]);
    expect(texts('.counts li')).toEqual(['Piano 0 of 1', 'Running 0 of 2']);

    await pick('Tue');
    expect(texts('.block')).toEqual(['18:00 Running 1 h · missed Done']);
  });

  it('counts a replaced block as done, and says that it was replaced', async () => {
    const replaced = aBlock(piano, { start: '07:15' });
    const other = aBlock(running);
    const changes = [aChange({ blockId: other.id, replaces: replaced.id })];
    await render(someWeeks({ topics, blocks: [replaced, other], changes }));

    expect(texts('.block.done')).toEqual(['07:15 Piano 1 h Replaced', '18:00 Running 1 h Done']);
    expect(texts('.counts li')).toEqual(['Piano 1 of 1', 'Running 1 of 1']);
  });

  it('asks nothing about a replaced block from 21:00', async () => {
    now = at('21:00');
    const replaced = aBlock(piano);
    const other = aBlock(running, { start: '07:15' });
    const changes = [aChange({ blockId: other.id, replaces: replaced.id })];
    await render(someWeeks({ topics, blocks: [replaced, other], changes }));

    expect(texts('.review')).toEqual([]);
  });

  it.each([
    { words: 'missed', answers: [] },
    { words: 'not done', answers: ['NOT_DONE'] as const },
  ])('asks which of a pair to do when the first one was $words', async ({ words, answers }) => {
    const pairOf = (id: string, swapsWith: string) => [
      aDefinition({ id, links: { ...NO_LINKS, swapsWith } }),
    ];
    const pair = [
      { ...piano, definitions: pairOf('piano', 'running') },
      { ...running, definitions: pairOf('running', 'piano') },
    ];
    const missed = aBlock(piano, { definitionId: 'piano', day: '2026-05-12' });
    const tonight = aBlock(running, { definitionId: 'running' });
    const changes = answers.map((status) => aChange({ blockId: missed.id, status }));
    await render(someWeeks({ topics: pair, blocks: [missed, tonight], changes }));
    expect(texts('.swap')).toEqual([`Do Piano instead. It was ${words} on Tuesday`]);

    element().querySelector<HTMLButtonElement>('.swap')?.click();
    await settle();

    expect(texts('.block h3')).toEqual(['Piano']);
    expect(texts('.when')).toEqual(['1 h · swapped']);
    expect(texts('.swap')).toEqual([`Do Running instead. It was ${words} on Tuesday`]);
    await undo();
    expect(texts('.block h3')).toEqual(['Running']);
  });

  it('shows an idea in the running block, and all day in one without a time', async () => {
    now = at('18:10');
    const withIdea = { ...piano, ideas: ['Scales'] };
    const running = aBlock(withIdea);
    const later = aBlock(withIdea, { start: '20:00' });
    const allDay = aBlockWithoutTime(withIdea, 'Some time today');
    await render(someWeeks({ topics: [withIdea], blocks: [running, later, allDay] }));

    expect(texts('app-block-idea p')).toHaveLength(2);
    await moveTo(at('19:30'));
    expect(texts('app-block-idea p')).toHaveLength(1);
  });

  describe('ticking off a task in a block', () => {
    const weeks = someWeeks({ topics, blocks: [aBlock(piano)] });
    const songs = ['First', 'Second', 'Third', 'Fourth'].map((name, index) =>
      aTask({ name, context: 'Piano', dueDate: `2026-05-1${index + 3}` }),
    );

    beforeEach(() => {
      now = at('18:10');
    });

    it('completes it today, and the next one moves up', async () => {
      await render(weeks, songs);
      expect(texts('.tasks .task')).toEqual(['First', 'Second', 'Third']);

      await tap('Complete: First');

      expect(texts('.tasks .task')).toEqual(['Second', 'Third', 'Fourth']);
      expect(texts('.when')).toEqual(['1 h · 1 task done']);
      const completed = await TestBed.inject(LocalStore).task(songs[0].id);
      expect(completed?.status).toBe('COMPLETED');
      expect(completed?.completedOn).toBe('2026-05-13');

      expect(offer().what).toBe('Completed — First');
      expect(offer().correction?.on).toBe('2026-05-13');
      await undo();

      expect(texts('.tasks .task')).toEqual(['First', 'Second', 'Third']);
      expect(texts('.when')).toEqual(['1 h']);
    });

    it('does not finish the block with its last task', async () => {
      await render(weeks, songs.slice(0, 1));

      await tap('Complete: First');

      expect(texts('.more')).toEqual(['No open tasks for this block.']);
      expect(texts('.block.done')).toEqual([]);
      expect(texts('.counts li')).toEqual(['Piano 0 of 1']);
    });

    it('closes the block when its time is up, with tasks left, and still says what was done', async () => {
      await render(weeks, songs);
      await tap('Complete: First');

      await moveTo(at('19:00'));

      expect(texts('.tasks .task')).toEqual([]);
      expect(texts('.block')).toEqual(['18:00 Piano 1 h · 1 task done Done']);
      expect(texts('.block.done')).toEqual([]);
    });
  });

  describe('the card about tasks that are due today', () => {
    const chores = aTopic({ name: 'Tasks', shows: 'REST' });
    const reading = aTopic({ name: 'Reading', givesWay: true });
    const sport = aTopic({ name: 'Sport', givesWay: true, whenMissed: 'RESCHEDULE' });
    /** Highest priority first. */
    const all = [piano, chores, sport, reading];
    const dueToday = (name: string) => aTask({ name, dueDate: '2026-05-13' });
    const bins = dueToday('Bins');
    const tonight = aBlock(reading, { start: '20:00' });
    const workout = aBlock(sport, { start: '19:00' });

    const card = () => texts('app-due-today')[0];
    const lines = () => texts('app-due-today li');
    const clearButton = () => texts('app-due-today .clear')[0];

    async function tapInCard(name: string): Promise<void> {
      const found = [...element().querySelectorAll<HTMLButtonElement>('app-due-today button')].find(
        (one) => one.textContent?.includes(name),
      );
      if (found === undefined) {
        throw new Error(`The card has no button "${name}".`);
      }
      found.click();
      await settle();
    }

    async function stateOf(block: FocusBlock): Promise<string> {
      const weeks = await TestBed.inject(LocalStore).focusWeeks();
      const found = blocksNow(weeks!).find((one) => one.block.id === block.id)!;
      const { day, start } = found.block;
      return [found.status, found.reason, day, start].filter(Boolean).join(' ');
    }

    it('lists them in the order of the overview, and goes when the last one is done', async () => {
      await render(someWeeks({ topics: all }), [
        aTask({ name: 'Bins', dueDate: '2026-05-13', importance: 'NOT_SO_IMPORTANT' }),
        aTask({ name: 'Tax', dueDate: '2026-05-13', importance: 'VERY_IMPORTANT' }),
        aTask({ name: 'Late', dueDate: '2026-05-12' }),
        aTask({ name: 'Tomorrow', dueDate: '2026-05-14' }),
        aTask({ name: 'Postponed', dueDate: '2026-05-13', startDate: '2026-05-14' }),
      ]);
      expect(texts('app-due-today h2')).toEqual(['2 tasks are due today']);
      expect(lines()).toEqual(['Tax', 'Bins']);

      await tap('Complete: Tax');
      expect(lines()).toEqual(['Bins']);
      await tap('Complete: Bins');
      expect(card()).toBeUndefined();

      await undo();
      expect(lines()).toEqual(['Bins']);
    });

    it('is not there for an overdue task alone', async () => {
      await render(someWeeks({ topics: all, blocks: [tonight] }), [
        aTask({ dueDate: '2026-05-12' }),
      ]);

      expect(card()).toBeUndefined();
    });

    it.each([
      ['is not over yet', {}, false],
      ['is running', { start: '11:30' }, false],
      ['is over', { start: '11:00' }, true],
      ['has only a label', { start: null, label: 'Wednesday evening' }, false],
      ['is on another day', { day: '2026-05-14' }, true],
    ])('looks at the tasks block: it %s', async (_, place, shown) => {
      await render(someWeeks({ topics: all, blocks: [aBlock(chores, place)] }), [bins]);

      expect(card() !== undefined).toBe(shown);
    });

    it('comes back when the tasks block of today is closed or its time is up', async () => {
      await render(someWeeks({ topics: all, blocks: [aBlock(chores)] }), [bins]);
      expect(card()).toBeUndefined();

      await tap('Done: Tasks');
      expect(lines()).toEqual(['Bins']);
      await undo();
      expect(card()).toBeUndefined();

      await moveTo(at('19:00'));
      expect(lines()).toEqual(['Bins']);
    });

    it('knows the topic of a tasks block after a swap', async () => {
      const block = aBlock(piano);
      const tasksTomorrow = aBlock(chores, { day: '2026-05-14' });
      const changes = [aChange({ blockId: block.id, status: null, swapsWith: tasksTomorrow.id })];
      await render(someWeeks({ topics: all, blocks: [block, tasksTomorrow], changes }), [bins]);

      expect(card()).toBeUndefined();
    });

    it('offers no block when none gives way', async () => {
      const blocks = [
        aBlock(piano, { start: '20:00' }),
        aBlock(reading, { start: '11:30' }),
        aBlock(reading, { day: '2026-05-14' }),
      ];
      await render(someWeeks({ topics: all, blocks }), [bins]);

      expect(lines()).toEqual(['Bins']);
      expect(clearButton()).toBeUndefined();
    });

    it('offers the lowest priority first, and then the next one', async () => {
      await render(someWeeks({ topics: all, blocks: [workout, tonight] }), [bins]);
      expect(clearButton()).toBe('Clear Reading, Wednesday 20:00 Becomes not done');

      await tapInCard('Clear Reading');

      expect(await stateOf(tonight)).toBe('NOT_DONE TASKS_DUE_TODAY 2026-05-13 20:00');
      expect(await stateOf(workout)).toBe('OPEN 2026-05-13 19:00');
      expect(texts('.block.not-done .when')).toEqual(['1 h · tasks due today']);
      expect(clearButton()).toContain('Clear Sport, Wednesday 19:00');
      expect(TestBed.inject(SyncService).queued()).toBe(1);

      await undo();
      expect(await stateOf(tonight)).toBe('OPEN 2026-05-13 20:00');
      expect(clearButton()).toContain('Clear Reading');
    });

    it('clears one block for a double tap, and the next one for a later tap', async () => {
      await render(someWeeks({ topics: all, blocks: [workout, tonight] }), [bins]);

      await tapInCard('Clear');
      await tapInCard('Clear');
      expect(await stateOf(workout)).toBe('OPEN 2026-05-13 19:00');

      now = new Date(now.getTime() + 1_000);
      await tapInCard('Clear');
      expect(await stateOf(workout)).toBe('NOT_DONE TASKS_DUE_TODAY 2026-05-13 19:00');
    });

    it.each([
      ['whose part of the day is still to come', 'Wednesday afternoon', null, true],
      ['whose part of the day is over', 'Wednesday morning', null, false],
      ['whose reminder is still to come', 'Wednesday evening', '18:00', true],
      ['whose reminder has passed', 'Wednesday evening', '11:00', false],
    ])('looks at a block with only a label %s', async (_, label, reminder, offered) => {
      const block = aBlockWithoutTime(reading, label, { reminder });
      await render(someWeeks({ topics: all, blocks: [block] }), [bins]);

      expect(clearButton() !== undefined).toBe(offered);
    });

    it('moves a block that may be rescheduled to the moment it named, and undo restores it', async () => {
      const allowedMoments = [
        anAllowedMoment({ weekday: 'SATURDAY', start: '10:00' }),
        anAllowedMoment({ weekday: 'FRIDAY', start: '20:30', costsFreeTime: true }),
      ];
      await render(someWeeks({ topics: all, blocks: [workout], allowedMoments }), [bins]);
      expect(clearButton()).toBe(
        'Clear Sport, Wednesday 19:00 Moves to Friday 20:30, which costs free time',
      );

      await tapInCard('Clear Sport');

      expect(await stateOf(workout)).toBe('OPEN 2026-05-15 20:30');
      expect(offer().what).toBe('Moved — Sport, Friday 20:30');
      expect(clearButton()).toBeUndefined();
      expect(TestBed.inject(SyncService).queued()).toBe(1);

      await undo();
      expect(await stateOf(workout)).toBe('OPEN 2026-05-13 19:00');
      expect(clearButton()).toContain('Clear Sport');
    });

    it('skips such a block when no moment is free', async () => {
      await render(someWeeks({ topics: all, blocks: [workout] }), [bins]);
      expect(clearButton()).toBe(
        'Clear Sport, Wednesday 19:00 Becomes not done, because no free moment is left this week',
      );

      await tapInCard('Clear Sport');

      expect(await stateOf(workout)).toBe('NOT_DONE TASKS_DUE_TODAY 2026-05-13 19:00');
      expect(offer().what).toBe('Not done — Sport');
    });

    it('leaves a block alone that was moved within today, and offers the next one', async () => {
      const allowedMoments = [
        anAllowedMoment({ weekday: 'WEDNESDAY', start: '19:00', topicId: sport.id }),
        anAllowedMoment({ weekday: 'WEDNESDAY', start: '21:00', topicId: sport.id }),
      ];
      const topicsNow = [piano, chores, reading, sport];
      const blocks = [workout, tonight];
      await render(someWeeks({ topics: topicsNow, blocks, allowedMoments }), [bins]);

      await tapInCard('Clear Sport');

      expect(await stateOf(workout)).toBe('OPEN 2026-05-13 21:00');
      expect(clearButton()).toContain('Clear Reading');
    });

    it('stays away until the next day after "Not now", also when the screen opens again', async () => {
      const weeks = someWeeks({ topics: all, blocks: [tonight] });
      const tasks = [bins, aTask({ name: 'Tax', dueDate: '2026-05-14' })];
      await render(weeks, tasks);

      await tapInCard('Not now');
      expect(card()).toBeUndefined();
      expect(await stateOf(tonight)).toBe('OPEN 2026-05-13 20:00');
      expect(TestBed.inject(SyncService).queued()).toBe(0);

      fixture.destroy();
      await render(null);
      await moveTo(at('23:59'));
      expect(card()).toBeUndefined();

      await moveTo(at('00:00', '2026-05-14'));
      expect(lines()).toEqual(['Tax']);
    });

    it('says nothing while this device does not know the blocks of today', async () => {
      await render(someWeeks({ monday: '2026-04-27', topics: all }), [bins]);

      expect(card()).toBeUndefined();
    });
  });

  it('shows a refused change, with the block open again', async () => {
    const block = aBlock(piano);
    const store = TestBed.inject(LocalStore);
    const queued = aQueuedChange({ change: aChange({ blockId: block.id }), topic: 'Piano' });
    await store.recordFocusChange(queued);
    await store.focusChangeRefused(queued, 404);
    await TestBed.inject(FocusOutbox).restore();

    await render(someWeeks({ topics, blocks: [block] }));

    expect(texts('.act')).toEqual(['Piano, 13 May — marked done']);
    expect(texts('.block.done')).toEqual([]);

    element().querySelector<HTMLElement>('.discard')?.click();
    await settle();
    expect(texts('.act')).toEqual([]);
  });

  it('fetches every minute while it is on screen, and no longer', async () => {
    radio(true);
    await render(someWeeks({ topics }));
    expect(fetches).toBe(1);

    vi.advanceTimersByTime(60_000);
    expect(fetches).toBe(2);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.advanceTimersByTime(60_000);
    expect(fetches).toBe(2);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    fixture.destroy();
    vi.advanceTimersByTime(60_000);
    expect(fetches).toBe(2);
  });

  describe('a day off', () => {
    const since = '2026-05-13T09:00:00Z';
    const today = { day: '2026-05-13', since };

    const turnButton = () => element().querySelector<HTMLButtonElement>('.turn');
    async function tapTurn(): Promise<void> {
      turnButton()?.click();
      await settle();
    }

    /** With a connection, so the screen shows what the server holds. */
    async function renderOnline(weeks: FocusWeeks): Promise<void> {
      radio(true);
      served = weeks;
      await render(weeks);
      await settle();
    }

    it('hides what is left undone and the fixed hours, and keeps what is done', async () => {
      const [done, skipped, open] = [
        aBlock(piano, { start: '08:00' }),
        aBlock(piano, { start: '10:00' }),
        aBlock(running),
      ];
      await render(
        someWeeks({
          topics,
          blocks: [done, skipped, open],
          fixedHours: [someFixedHours()],
          daysOff: [today],
          changes: [
            aChange({ blockId: done.id }),
            aChange({ blockId: skipped.id, status: 'NOT_DONE' }),
          ],
        }),
      );

      expect(texts('.off h3')).toEqual(['Day off']);
      expect(texts('.line > li')).toEqual(['08:00 Piano 1 h Done', 'Now, 12:00']);
      expect(texts('.counts li')).toEqual(['Piano 1 of 1']);
      expect(texts('app-day-buttons .off')).toEqual(['Wed 13, day off']);
    });

    it('is turned off and on with one button, and gives every block back', async () => {
      const block = aBlock(running);
      const changes = [aChange({ blockId: block.id, status: 'NOT_DONE', reason: 'FAMILY' })];
      await renderOnline(someWeeks({ topics, blocks: [block], changes }));
      const before = texts('.line > li');
      expect(texts('.turn')).toEqual(['Turn day off']);

      await tapTurn();
      expect(texts('.turn')).toEqual(['Turn day on']);
      expect(texts('.line > li')).toEqual([]);
      expect(texts('.nothing')).toEqual([]);

      await tapTurn();
      expect(texts('.line > li')).toEqual(before);
      expect(texts('app-day-buttons .off')).toEqual([]);
    });

    it.each(['11', '21'])('can be the past or the next week: the %s', async (date) => {
      await renderOnline(
        someWeeks({
          topics,
          blocks: [aBlock(piano, { day: `2026-05-${date}` })],
        }),
      );
      await pick(date);
      expect(texts('.block h3')).toEqual(['Piano']);

      await tapTurn();
      expect(texts('.block h3')).toEqual([]);
      expect(served?.daysOff.map(({ day }) => day)).toEqual([`2026-05-${date}`]);
    });

    it('cannot be changed without a connection, and still shows as off', async () => {
      await render(someWeeks({ topics, blocks: [aBlock(piano)], daysOff: [today] }));

      expect(turnButton()?.disabled).toBe(true);
      expect(texts('.turn')).toEqual(['Turn day on']);
      expect(texts('.off h3')).toEqual(['Day off']);
    });

    it('says so when the server does not take it', async () => {
      await renderOnline(someWeeks({ topics, blocks: [aBlock(piano)] }));
      served = null;

      await tapTurn();

      expect(texts('[role=alert]')).toEqual([
        'The server did not take that. Try again in a moment.',
      ]);
      expect(texts('.block h3')).toEqual(['Piano']);
    });

    it('shows a block that was moved there afterwards, and asks about it from 21:00', async () => {
      now = at('21:00');
      const [before, after] = [
        aBlock(piano, { day: '2026-05-14' }),
        aBlock(running, { day: '2026-05-14' }),
      ];
      const move = { status: null, day: '2026-05-13', start: '19:00' };
      await render(
        someWeeks({
          topics,
          blocks: [aBlock(piano), before, after],
          daysOff: [today],
          changes: [
            aChange({ ...move, blockId: before.id, dateTime: '2026-05-13T08:00:00Z' }),
            aChange({ ...move, blockId: after.id, dateTime: '2026-05-13T10:00:00Z' }),
          ],
        }),
      );

      expect(texts('.block')).toEqual(['19:00 Running 1 h · moved Done']);
      expect(texts('.counts li')).toEqual(['Running 0 of 1']);
      expect(texts('.review')).toEqual(['1 block of today is still open Review']);
    });

    it('does not show the card about tasks due today', async () => {
      const bins = aTask({ name: 'Bins', dueDate: '2026-05-13' });
      await render(someWeeks({ topics, daysOff: [today] }), [bins]);

      expect(texts('app-due-today')).toEqual([]);
    });

    it('still shows that card when another day is off', async () => {
      const bins = aTask({ name: 'Bins', dueDate: '2026-05-13' });
      await render(someWeeks({ topics, daysOff: [{ day: '2026-05-14', since }] }), [bins]);

      expect(texts('app-due-today h2')).toEqual(['1 task is due today']);
    });
  });

  it('counts the week of the day on screen, and opens and ticks off a block of next week', async () => {
    const nextWeek = aBlock(piano, { day: '2026-05-20' });
    await render(someWeeks({ topics, blocks: [aBlock(running), nextWeek] }));
    expect(texts('.days button')).toHaveLength(14);
    expect(texts('.counts li')).toEqual(['Running 0 of 1']);

    await pick('20');
    expect(texts('h2')).toEqual(['Wednesday 20 May']);
    expect(texts('.counts li')).toEqual(['Piano 0 of 1']);
    expect(element().querySelector('.counts')?.getAttribute('aria-label')).toBe(
      'Blocks done next week',
    );
    element().querySelector<HTMLButtonElement>('.open')?.click();
    expect(TestBed.inject(BlockSheets).showing()).toBe(nextWeek.id);

    await tap('Done: Piano');
    expect(texts('.counts li')).toEqual(['Piano 1 of 1']);
  });
});
