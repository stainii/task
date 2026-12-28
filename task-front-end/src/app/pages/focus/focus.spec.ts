import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../../clock';
import { FocusWeeks } from '../../domain/focus';
import {
  aBlock,
  aBlockWithoutTime,
  aTopic,
  someFixedHours,
  someWeeks,
} from '../../domain/focus.mother';
import { Task } from '../../domain/task';
import { aTask } from '../../domain/task.mother';
import { LocalStore } from '../../store/local-store';
import { FocusApi } from '../../sync/focus-api';
import { SyncService } from '../../sync/sync';
import { Focus } from './focus';

/**
 * The screen over the real store, with a server that never answers. So everything these tests see on
 * screen is there without a connection.
 */

const revision = signal(0);

let now: Date;
let fixture: ComponentFixture<Focus>;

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
    TestBed.configureTestingModule({
      providers: [
        { provide: NOW, useValue: () => now },
        { provide: SyncService, useValue: { revision } },
        { provide: FocusApi, useValue: { weeks: () => Promise.reject(new Error('offline')) } },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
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
      '07:15 Running 45 min',
      '09:00–17:30 Work',
      'Now, 12:00',
      '20:00 Piano 1 h 30 min',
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

    expect(texts('.block')).toEqual(['Running Wednesday afternoon · 1 h']);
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
    expect(texts('.line > li')).toEqual(['12:00 Piano 1 h']);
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
});
