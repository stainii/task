import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../clock';
import { BlockLinks, BlockNow, blocksNow, FocusBlock, FocusWeeks, NO_LINKS } from '../domain/focus';
import {
  aBlock,
  aBlockWithoutTime,
  aChange,
  aDefinition,
  anAllowedMoment,
  aTopic,
  someWeeks,
} from '../domain/focus.mother';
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

  it('treats a block of next week like a later one of this week', async () => {
    const nextWeek = aBlock(piano, { day: '2026-05-20' });
    const held = someWeeks({ topics, allowedMoments, blocks: [tonight, nextWeek] });
    await open(held, nextWeek);
    expect(texts('.moments button')).toEqual(['Friday 20:30, costs free time', 'Sunday 10:00']);
    expect(texts('option')[0]).toBe('Mon 18');
    expect(texts('option')).toHaveLength(7);

    await tap('Friday 20:30');
    expect(await stored(nextWeek)).toEqual({ status: 'OPEN', day: '2026-05-22', start: '20:30' });

    await open({ ...held, allowedMoments: [] }, nextWeek);
    expect(texts('.note')[0]).toBe('No free moment is left next week.');
    await tap('Family');
    expect((await stored(nextWeek)).status).toBe('NOT_DONE FAMILY');
    expect(toast().what).toBe('Not done — Piano. No free moment is left next week.');
  });

  it('keeps a block that is moved to a day off visible', async () => {
    const daysOff = [{ day: '2026-05-15', since: '2026-05-13T09:00:00Z' }];
    await open({ ...weeks, daysOff }, tonight);
    expect(texts('.moments button')).toEqual(['Sunday 10:00']);

    await fill('select', '2026-05-15');
    await tap('Move');

    const held = (await TestBed.inject(LocalStore).focusWeeks()) as FocusWeeks;
    const moved = blocksNow(held).find(({ block }) => block.id === tonight.id);
    expect(moved).toMatchObject({ hidden: false, block: { day: '2026-05-15' } });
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

  describe('of a block with links', () => {
    /** Wednesday 18:00. The other ones are of Piano: missed on Monday, and on Friday. */
    const run = aBlock(chores, { definitionId: 'run' });
    const monday = aBlock(piano, { definitionId: 'monday', day: '2026-05-11' });
    const friday = aBlock(piano, { definitionId: 'friday', day: '2026-05-15', start: '20:00' });

    function linked(links: Partial<BlockLinks>, blocks = [friday, monday, run]): FocusWeeks {
      const definition = aDefinition({ id: 'run', links: { ...NO_LINKS, ...links } });
      const running = { ...chores, name: 'Running', definitions: [definition] };
      return someWeeks({ topics: [piano, running], allowedMoments, blocks });
    }

    async function statuses(...blocks: FocusBlock[]): Promise<string[]> {
      return Promise.all(blocks.map(async (block) => (await stored(block)).status));
    }

    it('counts for the first open block of the other topic, and one undo restores both', async () => {
      await open(linked({ countsFor: piano.id }), run);
      expect(texts('.two-lines')).toEqual([
        'Done, counts for Piano too, Replaces Piano, Monday 18:00',
      ]);

      await tap('Done, counts for Piano too');

      expect(await statuses(run, monday, friday)).toEqual(['DONE', 'REPLACED', 'OPEN']);
      expect(toast().what).toBe('Done — Running. Counts for Piano, Monday 18:00.');
      expect(TestBed.inject(SyncService).queued()).toBe(1);
      await undo();
      expect(await statuses(run, monday, friday)).toEqual(['OPEN', 'OPEN', 'OPEN']);
    });

    it('passes over a block that is closed, and one of next week', async () => {
      const weeks = linked({ countsFor: piano.id }, [
        run,
        monday,
        aBlock(piano, { day: '2026-05-18' }),
      ]);
      const changes = [aChange({ blockId: monday.id, status: 'NOT_DONE' })];
      await open({ ...weeks, changes }, run);

      expect(texts('.two-lines')).toEqual([
        'Done, counts for Piano too, Piano has no open block left this week',
      ]);
      await tap('Done, counts for Piano too');

      expect(await statuses(run, monday)).toEqual(['DONE', 'NOT_DONE']);
    });

    it('does not offer to count for a topic that is paused', async () => {
      const weeks = linked({ countsFor: piano.id });
      const topics = weeks.topics.map((topic) => ({ ...topic, active: topic.id !== piano.id }));
      await open({ ...weeks, topics }, run);

      expect(texts('.two-lines')).toEqual([]);
    });

    it('stands in for the block you pick', async () => {
      await open(linked({ standsInFor: ['friday', 'monday', 'removed'] }), run);
      expect(texts('.stand-ins button')).toEqual(['Piano, Monday 18:00', 'Piano, Friday 20:00']);

      await tap('Piano, Friday');

      expect(await statuses(run, monday, friday)).toEqual(['DONE', 'OPEN', 'REPLACED']);
    });

    it('can still say so after a plain Done', async () => {
      await open(linked({ standsInFor: ['friday'] }), run);
      await tap('Done');
      expect(await statuses(run, friday)).toEqual(['DONE', 'OPEN']);

      toast().offer?.take();
      expect(TestBed.inject(BlockSheets).showing()).toBe(run.id);
      await openAgain(run);
      await tap('Piano, Friday');

      expect(await statuses(run, friday)).toEqual(['DONE', 'REPLACED']);
      await openAgain(run);
      expect(texts('.state')).toEqual(['Done, and counts for Piano, Friday 20:00']);
      expect(texts('.stand-ins button')).toEqual([]);
    });

    it('says what replaced a block, and opens both again', async () => {
      const changes = [aChange({ blockId: run.id, replaces: friday.id })];
      await open({ ...linked({}), changes }, friday);

      expect(texts('.state')).toEqual(['Replaced by Running, Wednesday 18:00']);
      expect(texts('h3')).toEqual([]);
      await tap('Open both again');

      expect(await statuses(run, friday)).toEqual(['OPEN', 'OPEN']);
    });

    describe('that swap', () => {
      const later = aBlockWithoutTime(piano, 'Saturday morning', {
        definitionId: 'later',
        day: '2026-05-16',
      });

      function pair(first: FocusBlock, second: FocusBlock): FocusWeeks {
        const definition = (id: string, swapsWith: string) =>
          aDefinition({ id, links: { ...NO_LINKS, swapsWith } });
        const topics = [
          { ...piano, definitions: [definition('later', 'run')] },
          { ...chores, name: 'Running', definitions: [definition('run', 'later')] },
        ];
        return someWeeks({ topics, blocks: [first, second] });
      }

      async function topicsOf(...blocks: FocusBlock[]): Promise<(string | undefined)[]> {
        const now = blocksNow((await TestBed.inject(LocalStore).focusWeeks()) as FocusWeeks);
        return blocks.map(({ id }) => now.find(({ block }) => block.id === id)?.topic.name);
      }

      it('exchanges the topics with one tap, and back with another', async () => {
        const nextWeek = { ...later, id: 'next', day: '2026-05-23' };
        const weeks = pair(run, later);
        await open({ ...weeks, blocks: [...weeks.blocks, nextWeek] }, run);

        await tap('Swap with Piano, Saturday morning');
        expect(await topicsOf(run, later, nextWeek)).toEqual(['Piano', 'Running', 'Piano']);
        expect(TestBed.inject(SyncService).queued()).toBe(1);
        await undo();
        expect(await topicsOf(run, later)).toEqual(['Running', 'Piano']);

        await openAgain(run);
        await tap('Swap with Piano');
        await openAgain(later);
        await tap('Swap with Piano, Wednesday 18:00');
        expect(await topicsOf(run, later)).toEqual(['Running', 'Piano']);
        await undo();
        expect(await topicsOf(run, later)).toEqual(['Piano', 'Running']);
      });

      it('lets you pick which one to do on the second moment when the first was missed', async () => {
        const missedRun = { ...run, day: '2026-05-12' };
        await open(pair(missedRun, later), later);

        await tap('Do Running instead. It was missed on Tuesday');

        expect(await topicsOf(missedRun, later)).toEqual(['Piano', 'Running']);
        await openAgain(missedRun);
        expect(button('Do this on Saturday morning, instead of Running')).toBeDefined();
      });

      it('lets you pick on the second moment as well when the first was not done', async () => {
        const skippedRun = { ...run, day: '2026-05-12' };
        const changes = [aChange({ blockId: run.id, status: 'NOT_DONE', reason: 'FAMILY' })];
        await open({ ...pair(skippedRun, later), changes }, later);

        await tap('Do Running instead. It was not done on Tuesday');

        expect(await topicsOf(skippedRun, later)).toEqual(['Piano', 'Running']);
        expect(await statuses(skippedRun, later)).toEqual(['NOT_DONE FAMILY', 'OPEN']);
        await openAgain(skippedRun);
        expect(button('Do this on Saturday morning, instead of Running')).toBeDefined();
      });

      it('is offered with a block that a day off hides', async () => {
        const daysOff = [{ day: later.day, since: '2026-05-13T09:00:00Z' }];
        await open({ ...pair(run, later), daysOff }, run);

        await tap('Swap with Piano, Saturday morning');

        expect(await topicsOf(run, later)).toEqual(['Piano', 'Running']);
      });

      it('is not offered when the second one was not done', async () => {
        const changes = [aChange({ blockId: later.id, status: 'NOT_DONE' })];
        await open({ ...pair(run, later), changes }, run);

        expect(texts('h3')).not.toContain('Swap for this week');
      });

      it('goes back after the link between the two is gone from the base week', async () => {
        const changes = [aChange({ blockId: run.id, status: null, swapsWith: later.id })];
        const weeks = pair(run, later);
        const topics = weeks.topics.map((topic) => ({ ...topic, definitions: [] }));
        await open({ ...weeks, topics, changes }, run);

        await tap('Swap with Running, Saturday morning');

        expect(await topicsOf(run, later)).toEqual(['Running', 'Piano']);
      });

      it('is not offered when one is closed, or when both are over', async () => {
        const changes = [aChange({ blockId: later.id })];
        await open({ ...pair(run, later), changes }, run);
        expect(texts('h3')).not.toContain('Swap for this week');

        const over = [
          { ...run, day: '2026-05-11' },
          { ...later, day: '2026-05-12' },
        ] as const;
        await open(pair(...over), over[0]);
        expect(texts('h3')).not.toContain('Swap for this week');
      });
    });
  });

  it('shows one idea, and another one after a tap', async () => {
    const topic = { ...piano, ideas: ['Scales', 'A new song'] };
    await open(someWeeks({ topics: [topic], blocks: [tonight] }), tonight);
    const [first] = texts('app-block-idea p');

    await tap('Another idea');
    const [second] = texts('app-block-idea p');
    expect([first, second].sort()).toEqual(['Idea:, A new song', 'Idea:, Scales']);

    await tap('Another idea');
    expect(texts('app-block-idea p')).toEqual([first]);
  });

  it('has no button for another idea when there is only one', async () => {
    const topic = { ...piano, ideas: ['Scales'] };
    await open(someWeeks({ topics: [topic], blocks: [tonight] }), tonight);

    expect(texts('app-block-idea p')).toEqual(['Idea:, Scales']);
    expect(button('Another idea')).toBeUndefined();
  });

  it('closes on Escape', async () => {
    await open(weeks, tonight);

    TestBed.inject(Overlays).escape();

    expect(TestBed.inject(BlockSheets).showing()).toBeNull();
  });
});
