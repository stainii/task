import { FocusChange, QueuedFocusChange } from './focus-changes';
import {
  AllowedMoment,
  BlockDefinition,
  FixedHours,
  FocusBlock,
  FocusWeeks,
  NO_LINKS,
  Topic,
} from './focus';

/** Builders for tests. Imported only by `*.spec.ts`. */

let minted = 0;

export function aTopic(overrides: Partial<Topic> = {}): Topic {
  return {
    id: `topic-${++minted}`,
    name: 'Piano',
    active: true,
    removed: false,
    whenMissed: 'LAPSE',
    shows: 'NONE',
    context: null,
    givesWay: false,
    ideas: [],
    definitions: [],
    ...overrides,
  };
}

/** Every Wednesday at 18:00, for an hour. */
export function aDefinition(overrides: Partial<BlockDefinition> = {}): BlockDefinition {
  return {
    id: `definition-${++minted}`,
    weekday: 'WEDNESDAY',
    minutes: 60,
    start: '18:00',
    label: null,
    reminder: null,
    links: NO_LINKS,
    ...overrides,
  };
}

/** Wednesday 13 May 2026, at 18:00, for an hour. */
export function aBlock(topic: Topic, overrides: Partial<FocusBlock> = {}): FocusBlock {
  return {
    id: `block-${++minted}`,
    definitionId: `definition-${++minted}`,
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

/** Friday at 20:30, for every topic and any length. */
export function anAllowedMoment(overrides: Partial<AllowedMoment> = {}): AllowedMoment {
  return {
    id: `moment-${++minted}`,
    weekday: 'FRIDAY',
    start: '20:30',
    topicId: null,
    maxMinutes: null,
    costsFreeTime: false,
    duringFixedHours: false,
    ...overrides,
  };
}

/** The weeks of 11 and 18 May 2026. */
export function someWeeks(overrides: Partial<FocusWeeks> = {}): FocusWeeks {
  return {
    monday: '2026-05-11',
    revision: 'revision-1',
    topics: [],
    fixedHours: [],
    allowedMoments: [],
    daysOff: [],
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
    reason: null,
    day: null,
    start: null,
    replaces: null,
    swapsWith: null,
    voids: null,
    ...overrides,
  };
}

export function aQueuedChange(overrides: Partial<QueuedFocusChange> = {}): QueuedFocusChange {
  return { change: aChange(), topic: 'Piano', day: '2026-05-13', ...overrides };
}
