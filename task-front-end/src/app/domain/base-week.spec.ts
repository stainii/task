import { describe, expect, it } from 'vitest';

import { BaseWeek, baseWeekOf, overlapsIn, problemsOf, toSend } from './base-week';
import { aDefinition, anAllowedMoment, aTopic, someFixedHours, someWeeks } from './focus.mother';

function aWeek(overrides: Partial<BaseWeek> = {}): BaseWeek {
  return { revision: 'revision-1', topics: [], fixedHours: [], allowedMoments: [], ...overrides };
}

describe('the base week behind the weeks', () => {
  it('leaves out a removed topic, and keeps the order of the others', () => {
    const topics = [
      aTopic({ name: 'Running' }),
      aTopic({ name: 'Piano' }),
      aTopic({ name: 'Choir', removed: true, active: false }),
    ];

    expect(baseWeekOf(someWeeks({ topics }))?.topics.map(({ name }) => name)).toEqual([
      'Running',
      'Piano',
    ]);
  });

  it('puts blocks, fixed hours and moments in the order of the week', () => {
    const topic = aTopic({
      definitions: [
        aDefinition({ id: 'label', weekday: 'MONDAY', start: null, label: 'Monday evening' }),
        aDefinition({ id: 'sunday', weekday: 'SUNDAY', start: '07:00' }),
        aDefinition({ id: 'monday', weekday: 'MONDAY', start: '23:00' }),
      ],
    });
    const week = baseWeekOf(
      someWeeks({
        topics: [topic],
        fixedHours: [
          someFixedHours({ id: 'late', from: '13:00' }),
          someFixedHours({ id: 'early' }),
        ],
        allowedMoments: [
          anAllowedMoment({ id: 'friday' }),
          anAllowedMoment({ id: 'tuesday', weekday: 'TUESDAY' }),
        ],
      }),
    );

    expect(week?.topics[0].definitions.map(({ id }) => id)).toEqual(['monday', 'label', 'sunday']);
    expect(week?.fixedHours.map(({ id }) => id)).toEqual(['early', 'late']);
    expect(week?.allowedMoments.map(({ id }) => id)).toEqual(['tuesday', 'friday']);
  });

  it('is not there when the weeks were stored before the server sent it', () => {
    expect(baseWeekOf(someWeeks({ revision: null }))).toBeNull();
  });
});

describe('overlapping blocks', () => {
  const piano = (start: string, minutes = 60) =>
    aTopic({ name: 'Piano', definitions: [aDefinition({ start, minutes })] });
  const running = aTopic({
    name: 'Running',
    definitions: [aDefinition({ start: '19:00', minutes: 30 })],
  });

  it.each([
    ['18:00', 0],
    ['18:01', 1],
    ['19:29', 1],
    ['19:30', 0],
  ])('an hour at %s overlaps with 19:00 to 19:30 %i times', (start, count) => {
    expect(overlapsIn(aWeek({ topics: [piano(start), running] }))).toHaveLength(count);
  });

  it('names both blocks, the earlier one first', () => {
    expect(overlapsIn(aWeek({ topics: [running, piano('18:30')] }))).toEqual([
      {
        weekday: 'WEDNESDAY',
        first: { topic: 'Piano', start: '18:30' },
        second: { topic: 'Running', start: '19:00' },
      },
    ]);
  });

  it('ignores another day, a paused topic, and a block without a time', () => {
    const topics = [
      running,
      aTopic({ definitions: [aDefinition({ weekday: 'THURSDAY', start: '19:00' })] }),
      aTopic({ active: false, definitions: [aDefinition({ start: '19:00' })] }),
      aTopic({ definitions: [aDefinition({ start: null, label: 'Evening' })] }),
      aTopic({ definitions: [aDefinition({ start: '' })] }),
    ];

    expect(overlapsIn(aWeek({ topics }))).toEqual([]);
  });
});

describe('what keeps a base week from being saved', () => {
  it('is nothing when it is complete, also when blocks overlap', () => {
    const topics = [
      aTopic({ name: 'Piano', shows: 'CONTEXT', context: 'Piano', definitions: [aDefinition()] }),
      aTopic({
        name: 'Chores',
        shows: 'REST',
        definitions: [
          aDefinition(),
          aDefinition({ start: '23:00', minutes: 60 }),
          aDefinition({ start: null, label: 'Evening', reminder: '19:00' }),
        ],
      }),
    ];
    const week = aWeek({
      topics,
      fixedHours: [someFixedHours()],
      allowedMoments: [anAllowedMoment({ maxMinutes: 45 })],
    });

    expect(problemsOf(week)).toEqual([]);
  });

  it('is a second topic that shows the rest, also when one is paused', () => {
    const topics = [
      aTopic({ name: 'Chores', shows: 'REST' }),
      aTopic({ name: 'Admin', shows: 'REST', active: false }),
    ];

    expect(problemsOf(aWeek({ topics }))).toEqual([
      'Only one topic can show all other tasks. Now Chores and Admin do.',
    ]);
  });

  it.each([
    [{ name: ' ' }, 'Every topic needs a name.'],
    [{ shows: 'CONTEXT' as const, context: ' ' }, 'Piano needs the context whose tasks it shows.'],
    [{ definitions: [aDefinition({ start: '' })] }, 'A block of Piano needs a time.'],
    [
      { definitions: [aDefinition({ start: null, label: '' })] },
      'A block of Piano needs words for its moment.',
    ],
    [
      { definitions: [aDefinition({ minutes: NaN })] },
      'A block of Piano needs a length in minutes.',
    ],
    [{ definitions: [aDefinition({ minutes: 0 })] }, 'A block of Piano needs a length in minutes.'],
    [
      { definitions: [aDefinition({ start: '23:01', minutes: 60 })] },
      'A block of Piano goes past midnight.',
    ],
  ])('is a topic with %j', (fields, problem) => {
    expect(problemsOf(aWeek({ topics: [aTopic({ name: 'Piano', ...fields })] }))).toEqual([
      problem,
    ]);
  });

  it('is two topics with one name', () => {
    const topics = [aTopic({ name: 'Piano' }), aTopic({ name: 'Piano ' })];

    expect(problemsOf(aWeek({ topics }))).toEqual(['There are two topics with the name Piano.']);
  });

  it.each([
    [{ from: '' }, 'The fixed hours Work need a start and an end.'],
    [{ from: '09:00', to: '09:00' }, 'The fixed hours Work must end after they start.'],
    [{ name: '' }, 'Fixed hours need a name.'],
  ])('is fixed hours with %j', (fields, problem) => {
    expect(problemsOf(aWeek({ fixedHours: [someFixedHours(fields)] }))).toEqual([problem]);
  });

  it.each([
    [{ start: '' }, 'An allowed moment needs a time.'],
    [
      { maxMinutes: 0 },
      'The longest block of an allowed moment must be a whole number of minutes.',
    ],
  ])('is an allowed moment with %j', (fields, problem) => {
    expect(problemsOf(aWeek({ allowedMoments: [anAllowedMoment(fields)] }))).toEqual([problem]);
  });
});

it('sends a context as the tasks spell it, and no outer spaces', () => {
  const topic = aTopic({
    name: ' Piano ',
    shows: 'CONTEXT',
    context: ' piano',
    definitions: [aDefinition({ start: null, label: ' Evening ' })],
  });

  const sent = toSend(
    aWeek({ topics: [topic], fixedHours: [someFixedHours({ name: ' Work ' })] }),
    ['Piano'],
  );

  expect(sent.topics[0]).toMatchObject({
    name: 'Piano',
    context: 'Piano',
    definitions: [{ label: 'Evening' }],
  });
  expect(sent.fixedHours[0].name).toBe('Work');
});
