import { describe, expect, it } from 'vitest';

import { covers, dayLine, progressOf, tasksOf, weekOf } from './focus';
import { aBlock, aBlockWithoutTime, aTopic, someFixedHours, someWeeks } from './focus.mother';
import { aTask } from './task.mother';

const WEDNESDAY = '2026-05-13';

describe('the days of a week', () => {
  it.each([
    ['a Monday', '2026-05-11'],
    ['a Sunday', '2026-05-17'],
  ])('start on Monday, asked on %s', (_, day) => {
    expect(weekOf(day)).toEqual([
      '2026-05-11',
      '2026-05-12',
      '2026-05-13',
      '2026-05-14',
      '2026-05-15',
      '2026-05-16',
      '2026-05-17',
    ]);
  });

  it('are seven different days in a week with a clock change', () => {
    expect(weekOf('2026-03-29')[6]).toBe('2026-03-29');
    expect(weekOf('2026-10-25')[0]).toBe('2026-10-19');
  });

  it('are held for two weeks and no longer', () => {
    const weeks = someWeeks({ monday: '2026-05-11' });

    expect(covers(weeks, '2026-05-10')).toBe(false);
    expect(covers(weeks, '2026-05-11')).toBe(true);
    expect(covers(weeks, '2026-05-24')).toBe(true);
    expect(covers(weeks, '2026-05-25')).toBe(false);
  });
});

describe('the line of a day', () => {
  const topic = aTopic();

  function lineOf(weeks: Parameters<typeof someWeeks>[0]): string[] {
    return dayLine(someWeeks({ topics: [topic], ...weeks }), WEDNESDAY).map((entry) =>
      entry.kind === 'fixed' ? entry.hours.name : (entry.block.start ?? entry.block.label ?? ''),
    );
  }

  it('orders blocks and fixed hours by time, and leaves out other days', () => {
    expect(
      lineOf({
        blocks: [
          aBlock(topic, { start: '20:00' }),
          aBlock(topic, { start: '07:30' }),
          aBlock(topic, { day: '2026-05-14', start: '10:00' }),
        ],
        fixedHours: [
          someFixedHours({ name: 'Dinner', from: '18:00', to: '19:00' }),
          someFixedHours({ name: 'Work', from: '09:00' }),
          someFixedHours({ name: 'Elsewhere', weekday: 'THURSDAY' }),
        ],
      }),
    ).toEqual(['07:30', 'Work', 'Dinner', '20:00']);
  });

  it('places a block without a time by its reminder', () => {
    expect(
      lineOf({
        blocks: [
          aBlock(topic, { start: '14:00' }),
          aBlockWithoutTime(topic, 'After the market', { reminder: '13:30' }),
          aBlock(topic, { start: '13:00' }),
        ],
      }),
    ).toEqual(['13:00', 'After the market', '14:00']);
  });

  it('places a block without a time or a reminder at the end of the part of the day it names', () => {
    expect(
      lineOf({
        blocks: [
          aBlockWithoutTime(topic, 'Sometime'),
          aBlockWithoutTime(topic, 'Wednesday afternoon'),
          aBlockWithoutTime(topic, 'Wednesday morning'),
          ...['11:00', '12:00', '17:30', '18:00', '23:00'].map((start) => aBlock(topic, { start })),
        ],
      }),
    ).toEqual([
      '11:00',
      'Wednesday morning',
      '12:00',
      '17:30',
      'Wednesday afternoon',
      '18:00',
      '23:00',
      'Sometime',
    ]);
  });
});

describe('a running block', () => {
  const block = aBlock(aTopic(), { start: '18:00', minutes: 60 });

  it.each([
    ['the minute before', 18 * 60 - 1, null],
    ['its first minute', 18 * 60, { percent: 0, minutesLeft: 60 }],
    ['three quarters in', 18 * 60 + 45, { percent: 75, minutesLeft: 15 }],
    ['its last minute', 18 * 60 + 59, { percent: 98, minutesLeft: 1 }],
    ['when the time is up', 19 * 60, null],
  ])('at %s', (_, now, progress) => {
    expect(progressOf(block, now)).toEqual(progress);
  });

  it('is never one without a time', () => {
    const labelled = aBlockWithoutTime(aTopic(), 'Wednesday evening', { reminder: '18:00' });

    expect(progressOf(labelled, 18 * 60)).toBeNull();
  });
});

describe('the tasks of a block', () => {
  const piano = aTopic({ shows: 'CONTEXT', context: 'Piano' });
  const chores = aTopic({ name: 'Chores', shows: 'REST' });
  const topics = [piano, chores];

  const scales = aTask({ name: 'Scales', context: 'Piano', importance: 'NOT_SO_IMPORTANT' });
  const sonata = aTask({ name: 'Sonata', context: 'Piano', importance: 'VERY_IMPORTANT' });
  const bins = aTask({ name: 'Bins', context: 'House' });

  function names(topic = chores, tasks = [scales, sonata, bins], among = topics): string[] {
    return tasksOf(topic, among, tasks, WEDNESDAY).map((task) => task.name);
  }

  it('are those of its context, in the order of the overview', () => {
    expect(names(piano)).toEqual(['Sonata', 'Scales']);
  });

  it('are none when the topic shows none', () => {
    expect(names(aTopic())).toEqual([]);
  });

  it('leave out what is closed, and what the overview does not ask for yet', () => {
    const closed = aTask({ context: 'Piano', status: 'COMPLETED' });
    const postponed = aTask({ context: 'Piano', startDate: '2026-05-14', dueDate: '2026-05-01' });

    expect(names(piano, [closed, postponed])).toEqual([]);
  });

  it('are the rest: without the contexts of active topics', () => {
    expect(names()).toEqual(['Bins']);
  });

  it('are the rest: with a task of such a context once it is due today or overdue', () => {
    const today = aTask({ name: 'Today', context: 'Piano', dueDate: WEDNESDAY });
    const overdue = aTask({ name: 'Overdue', context: 'Piano', dueDate: '2026-05-12' });
    const tomorrow = aTask({ name: 'Tomorrow', context: 'Piano', dueDate: '2026-05-14' });

    expect(names(chores, [bins, today, overdue, tomorrow])).toEqual(['Overdue', 'Today', 'Bins']);
  });

  it('are the rest: with every task of a paused topic’s context', () => {
    expect(names(chores, undefined, [{ ...piano, active: false }, chores])).toEqual([
      'Sonata',
      'Bins',
      'Scales',
    ]);
  });
});
