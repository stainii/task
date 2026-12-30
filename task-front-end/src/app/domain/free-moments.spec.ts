import { describe, expect, it } from 'vitest';

import { blocksNow, FocusBlock, FocusWeeks, minuteOf } from './focus';
import {
  aBlock,
  aBlockWithoutTime,
  aChange,
  anAllowedMoment,
  aTopic,
  someFixedHours,
  someWeeks,
} from './focus.mother';
import { daysLeft, freeMoments, whyNotTo } from './free-moments';

/** The block of Monday 11 May moves, for an hour. It is Wednesday at noon, unless a test says otherwise. */
const piano = aTopic({ name: 'Piano', whenMissed: 'RESCHEDULE' });
const running = aTopic({ name: 'Running' });
const moving = aBlock(piano, { day: '2026-05-11' });

function weeksWith(overrides: Partial<FocusWeeks>): FocusWeeks {
  return someWeeks({
    topics: [piano, running],
    ...overrides,
    blocks: [moving, ...(overrides.blocks ?? [])],
  });
}

function free(
  overrides: Partial<FocusWeeks>,
  { today = '2026-05-13', now = '12:00', block = moving } = {},
): string[] {
  const weeks = weeksWith(overrides);
  return freeMoments(weeks, target(weeks, block), today, minuteOf(now)).map(
    ({ day, start }) => `${day} ${start}`,
  );
}

function target(weeks: FocusWeeks, block: FocusBlock) {
  const found = blocksNow(weeks).find((entry) => entry.block.id === block.id);
  if (found === undefined) {
    throw new Error('This block is not in these weeks.');
  }
  return found;
}

const friday = anAllowedMoment({ weekday: 'FRIDAY', start: '20:30' });

describe('the free moments for a block', () => {
  it('are the allowed ones of its own week, earliest first', () => {
    const allowedMoments = [
      anAllowedMoment({ weekday: 'SUNDAY', start: '09:30', costsFreeTime: true }),
      friday,
      anAllowedMoment({ weekday: 'FRIDAY', start: '07:15' }),
      anAllowedMoment({ weekday: 'TUESDAY' }),
    ];

    expect(free({ allowedMoments })).toEqual([
      '2026-05-15 07:15',
      '2026-05-15 20:30',
      '2026-05-17 09:30',
    ]);
  });

  it('say which of them cost free time', () => {
    const weeks = weeksWith({
      allowedMoments: [friday, anAllowedMoment({ weekday: 'SUNDAY', costsFreeTime: true })],
    });

    const moments = freeMoments(weeks, target(weeks, moving), '2026-05-13', 0);

    expect(moments.map((moment) => moment.costsFreeTime)).toEqual([false, true]);
  });

  it('say so once when two allowed moments share a time and one costs free time', () => {
    const costly = anAllowedMoment({ weekday: 'FRIDAY', start: '20:30', costsFreeTime: true });
    const own = anAllowedMoment({ weekday: 'FRIDAY', start: '20:30', topicId: piano.id });

    for (const allowedMoments of [
      [costly, own],
      [own, costly],
    ]) {
      const weeks = weeksWith({ allowedMoments });
      expect(freeMoments(weeks, target(weeks, moving), '2026-05-13', 0)).toEqual([
        { day: '2026-05-15', start: '20:30', costsFreeTime: true },
      ]);
    }
  });

  it.each([
    ['a minute before it', '20:29', 1],
    ['at its start', '20:30', 1],
    ['a minute after its start', '20:31', 0],
  ])('include one of today %s', (_, now, count) => {
    expect(free({ allowedMoments: [friday] }, { today: '2026-05-15', now })).toHaveLength(count);
  });

  it('run out on Sunday, and never go on into next week', () => {
    const allowedMoments = [friday, anAllowedMoment({ weekday: 'SUNDAY', start: '18:00' })];

    expect(free({ allowedMoments }, { today: '2026-05-17', now: '18:00' })).toHaveLength(1);
    expect(free({ allowedMoments }, { today: '2026-05-17', now: '18:01' })).toEqual([]);
    expect(free({ allowedMoments }, { today: '2026-05-18', now: '00:00' })).toEqual([]);
  });

  it.each([
    ['ends when it starts', '19:30', 60, 1],
    ['runs a minute into it', '19:30', 61, 0],
    ['starts when it ends', '21:30', 60, 1],
    ['starts a minute before it ends', '21:29', 60, 0],
    ['lies inside it', '20:45', 15, 0],
  ])('leave out one where another block %s', (_, start, minutes, count) => {
    const blocks = [aBlock(running, { day: '2026-05-15', start, minutes })];

    expect(free({ allowedMoments: [friday], blocks })).toHaveLength(count);
  });

  it('follow a block that was moved: its new place is taken, and its old one is free', () => {
    const other = aBlock(running, { day: '2026-05-15', start: '20:30' });
    const allowedMoments = [friday, anAllowedMoment({ weekday: 'SATURDAY', start: '10:00' })];
    const moved = aChange({
      blockId: other.id,
      status: null,
      day: '2026-05-16',
      start: '10:00',
    });

    expect(free({ allowedMoments, blocks: [other] })).toEqual(['2026-05-16 10:00']);
    expect(free({ allowedMoments, blocks: [other], changes: [moved] })).toEqual([
      '2026-05-15 20:30',
    ]);
  });

  it('see a block that was replaced as free time', () => {
    const replaced = aBlock(running, { day: '2026-05-15', start: '20:30' });
    const other = aBlock(running);
    const changes = [aChange({ blockId: other.id, replaces: replaced.id })];

    expect(free({ allowedMoments: [friday], blocks: [replaced, other], changes })).toHaveLength(1);
  });

  it.each([
    ['NOT_DONE', 1],
    ['DONE', 0],
  ] as const)('see a block that is %s', (status, count) => {
    const other = aBlock(running, { day: '2026-05-15', start: '20:30' });
    const changes = [aChange({ blockId: other.id, status })];

    expect(free({ allowedMoments: [friday], blocks: [other], changes })).toHaveLength(count);
  });

  it('do not see a block without a start time', () => {
    const blocks = [aBlockWithoutTime(running, 'Friday evening', { day: '2026-05-15' })];

    expect(free({ allowedMoments: [friday], blocks })).toHaveLength(1);
  });

  it('leave out one in fixed hours, unless the moment says that it may be there', () => {
    const fixedHours = [someFixedHours({ weekday: 'FRIDAY', from: '21:29', to: '22:00' })];
    const inside = { ...friday, duringFixedHours: true };

    expect(free({ allowedMoments: [friday], fixedHours })).toEqual([]);
    expect(free({ allowedMoments: [inside], fixedHours })).toHaveLength(1);
    expect(
      free({ allowedMoments: [friday], fixedHours: [{ ...fixedHours[0], from: '21:30' }] }),
    ).toHaveLength(1);
  });

  it('are only for the topic they name, and for a block that is short enough', () => {
    expect(free({ allowedMoments: [{ ...friday, topicId: piano.id }] })).toHaveLength(1);
    expect(free({ allowedMoments: [{ ...friday, topicId: running.id }] })).toEqual([]);
    expect(free({ allowedMoments: [{ ...friday, maxMinutes: 60 }] })).toHaveLength(1);
    expect(free({ allowedMoments: [{ ...friday, maxMinutes: 59 }] })).toEqual([]);
  });

  it('name a moment once when two entries allow it', () => {
    expect(free({ allowedMoments: [friday, { ...friday, id: 'again' }] })).toHaveLength(1);
  });

  it('leave out the place where the block is', () => {
    const there = aBlock(piano, { day: '2026-05-15', start: '20:30' });

    expect(free({ allowedMoments: [friday], blocks: [there] }, { block: there })).toEqual([]);
  });
});

describe('a day off', () => {
  it('has no free moments, but the user may still pick it', () => {
    const daysOff = [{ day: '2026-05-15', since: '2026-05-11T12:00:00Z' }];
    const saturday = anAllowedMoment({ weekday: 'SATURDAY' });
    const weeks = weeksWith({ allowedMoments: [anAllowedMoment(), saturday], daysOff });
    const now = minuteOf('12:00');

    expect(freeMoments(weeks, target(weeks, moving), '2026-05-13', now)).toMatchObject([
      { day: '2026-05-16' },
    ]);
    expect(
      whyNotTo(target(weeks, moving), { day: '2026-05-15', start: '20:30' }, '2026-05-13', now),
    ).toBeNull();
  });
});

describe('a day and time of your own', () => {
  const weeks = weeksWith({ blocks: [aBlock(running, { day: '2026-05-15', start: '20:00' })] });
  const why = (day: string, start: string) =>
    whyNotTo(target(weeks, moving), { day, start }, '2026-05-13', minuteOf('12:00'));

  it('may overlap another block', () => {
    expect(why('2026-05-15', '20:00')).toBeNull();
  });

  it.each([
    ['2026-05-13', '11:59', 'OVER'],
    ['2026-05-13', '12:00', null],
    ['2026-05-15', '23:00', null],
    ['2026-05-15', '23:01', 'PAST_MIDNIGHT'],
    ['2026-05-15', '', 'NO_TIME'],
  ])('is checked on %s at %s', (day, start, expected) => {
    expect(why(day, start)).toBe(expected);
  });

  it('can be on any day that is left of its week', () => {
    expect(daysLeft(target(weeks, moving), '2026-05-16')).toEqual(['2026-05-16', '2026-05-17']);
    expect(daysLeft(target(weeks, moving), '2026-05-18')).toEqual([]);
  });
});
