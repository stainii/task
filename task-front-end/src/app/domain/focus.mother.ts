import { FocusChange, QueuedFocusChange } from './focus-changes';
import { FixedHours, FocusBlock, FocusWeeks, Topic } from './focus';

/** Builders for tests. Imported only by `*.spec.ts`. */

let minted = 0;

export function aTopic(overrides: Partial<Topic> = {}): Topic {
  return {
    id: `topic-${++minted}`,
    name: 'Piano',
    active: true,
    whenMissed: 'LAPSE',
    shows: 'NONE',
    context: null,
    givesWay: false,
    ...overrides,
  };
}

/** Wednesday 13 May 2026, at 18:00, for an hour. */
export function aBlock(topic: Topic, overrides: Partial<FocusBlock> = {}): FocusBlock {
  return {
    id: `block-${++minted}`,
    topicId: topic.id,
    day: '2026-05-13',
    minutes: 60,
    start: '18:00',
    label: null,
    reminder: null,
    ...overrides,
  };
}

export function aBlockWithoutTime(
  topic: Topic,
  label: string,
  overrides: Partial<FocusBlock> = {},
): FocusBlock {
  return aBlock(topic, { start: null, label, ...overrides });
}

export function someFixedHours(overrides: Partial<FixedHours> = {}): FixedHours {
  return {
    id: `fixed-${++minted}`,
    weekday: 'WEDNESDAY',
    from: '09:00',
    to: '17:00',
    name: 'Work',
    ...overrides,
  };
}

/** The weeks of 11 and 18 May 2026. */
export function someWeeks(overrides: Partial<FocusWeeks> = {}): FocusWeeks {
  return {
    monday: '2026-05-11',
    topics: [],
    fixedHours: [],
    blocks: [],
    changes: [],
    ...overrides,
  };
}

/** The block is ticked off, at 18:30. */
export function aChange(overrides: Partial<FocusChange> = {}): FocusChange {
  return {
    id: `change-${++minted}`,
    blockId: 'block',
    dateTime: '2026-05-13T18:30:00+02:00',
    status: 'DONE',
    voids: null,
    ...overrides,
  };
}

export function aQueuedChange(overrides: Partial<QueuedFocusChange> = {}): QueuedFocusChange {
  return { change: aChange(), topic: 'Piano', day: '2026-05-13', ...overrides };
}
