import { describe, expect, it } from 'vitest';

import { FocusWeeks, weekOf } from './focus';
import {
  aBlock,
  aBlockWithoutTime,
  aChange,
  aTopic,
  someFixedHours,
  someWeeks,
} from './focus.mother';
import { hourSchedule, weekRows } from './week';

const MONDAY = '2026-05-11';
const TUESDAY = '2026-05-12';
const WEDNESDAY = '2026-05-13';
const THURSDAY = '2026-05-14';
const DAYS = weekOf(WEDNESDAY);

describe('the week by topic', () => {
  const piano = aTopic({ name: 'Piano' });

  function statesOf(weeks: Partial<FocusWeeks>): string[][] {
    const [row] = weekRows(someWeeks({ topics: [piano], ...weeks }), DAYS, WEDNESDAY);
    return row.days.map((day) => day.blocks.map((block) => block.state));
  }

  it('calls an open block missed once its day is over, and no sooner', () => {
    const blocks = [TUESDAY, WEDNESDAY, THURSDAY].map((day) =>
      aBlock(piano, { day, start: '00:15', minutes: 15 }),
    );

    expect(statesOf({ blocks })).toEqual([[], ['MISSED'], ['PLANNED'], ['PLANNED'], [], [], []]);
  });

  it('calls a block done on any day, also when it was ticked off late', () => {
    const blocks = [MONDAY, WEDNESDAY, THURSDAY].map((day) => aBlock(piano, { day }));
    const changes = blocks.map((block) => aChange({ blockId: block.id }));

    expect(statesOf({ blocks, changes })).toEqual([['DONE'], [], ['DONE'], ['DONE'], [], [], []]);
  });

  it('keeps two blocks of one day, in the order of the day', () => {
    const [row] = weekRows(
      someWeeks({
        topics: [piano],
        blocks: [
          aBlock(piano, { start: '20:00' }),
          aBlockWithoutTime(piano, 'Wednesday afternoon'),
          aBlock(piano, { start: '07:15' }),
        ],
      }),
      DAYS,
      WEDNESDAY,
    );

    expect(row.days[2].blocks.map(({ block }) => block.start ?? block.label)).toEqual([
      '07:15',
      'Wednesday afternoon',
      '20:00',
    ]);
  });

  it('counts the blocks of this week per topic, highest priority first', () => {
    const running = aTopic({ name: 'Running' });
    const done = aBlock(piano, { day: MONDAY });
    const rows = weekRows(
      someWeeks({
        topics: [piano, running],
        blocks: [
          aBlock(running),
          done,
          aBlock(piano, { day: THURSDAY }),
          aBlock(piano, { day: '2026-05-18' }),
        ],
        changes: [aChange({ blockId: done.id })],
      }),
      DAYS,
      WEDNESDAY,
    );

    expect(rows.map((row) => [row.topic.name, row.done, row.planned])).toEqual([
      ['Piano', 1, 2],
      ['Running', 0, 1],
    ]);
  });

  it('keeps a topic without a block this week', () => {
    const paused = aTopic({ name: 'Choir', active: false });
    const rows = weekRows(someWeeks({ topics: [piano, paused] }), DAYS, WEDNESDAY);

    expect(rows.map((row) => [row.topic.name, row.planned])).toEqual([
      ['Piano', 0],
      ['Choir', 0],
    ]);
  });
});

describe('the week by hour', () => {
  const piano = aTopic({ name: 'Piano' });
  const running = aTopic({ name: 'Running' });

  function scheduleOf(weeks: Partial<FocusWeeks>) {
    return hourSchedule(someWeeks({ topics: [piano, running], ...weeks }), DAYS, WEDNESDAY);
  }

  it('puts blocks and fixed hours on their day, and a block without a time apart', () => {
    const timed = aBlock(piano, { start: '18:30', minutes: 45 });
    const labelled = aBlockWithoutTime(running, 'After lunch', { reminder: '14:00' });
    const work = someFixedHours({ from: '09:00', to: '17:30' });

    const wednesday = scheduleOf({ blocks: [timed, labelled], fixedHours: [work] }).days[2];

    expect(wednesday.day).toBe(WEDNESDAY);
    expect(wednesday.timed).toMatchObject([
      { kind: 'fixed', hours: work, from: 9 * 60, to: 17 * 60 + 30 },
      { kind: 'block', block: timed, from: 18 * 60 + 30, to: 19 * 60 + 15, lane: 0, lanes: 1 },
    ]);
    expect(wednesday.untimed.map(({ block }) => block)).toEqual([labelled]);
  });

  it('orders blocks and fixed hours together', () => {
    const entries = scheduleOf({
      blocks: [aBlock(piano, { start: '18:00' }), aBlock(piano, { start: '07:15' })],
      fixedHours: [someFixedHours({ from: '09:00', to: '17:30' })],
    }).days[2].timed;

    expect(entries.map((entry) => entry.kind)).toEqual(['block', 'fixed', 'block']);
  });

  it('runs over whole hours, from the first thing of the week to the last', () => {
    const { from, to } = scheduleOf({
      blocks: [aBlock(piano, { day: MONDAY, start: '06:45' })],
      fixedHours: [someFixedHours({ from: '09:00', to: '21:15' })],
    });

    expect([from, to]).toEqual([6 * 60, 22 * 60]);
  });

  it('shows the working day when nothing has a time', () => {
    const { from, to } = scheduleOf({ blocks: [aBlockWithoutTime(piano, 'Whenever')] });

    expect([from, to]).toEqual([8 * 60, 18 * 60]);
  });

  it('ends at midnight, also for a block that goes on', () => {
    const { to, days } = scheduleOf({ blocks: [aBlock(piano, { start: '23:30', minutes: 60 })] });

    expect(to).toBe(24 * 60);
    expect(days[2].timed[0].to).toBe(24 * 60);
  });

  it('puts blocks that overlap beside each other, and gives the others the full width', () => {
    const lanes = scheduleOf({
      blocks: [
        aBlock(piano, { start: '18:00', minutes: 60 }),
        aBlock(running, { start: '18:30', minutes: 60 }),
        aBlock(piano, { start: '19:00', minutes: 60 }),
        aBlock(running, { start: '20:00', minutes: 60 }),
      ],
    }).days[2].timed.map((entry) => (entry.kind === 'block' ? [entry.lane, entry.lanes] : null));

    expect(lanes).toEqual([
      [0, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ]);
  });
});
