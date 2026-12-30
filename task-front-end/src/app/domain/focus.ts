import { isDue, startedWork } from './bands';
import { addDays, daysUntil, IsoDate, today as dayOf } from './dates';
import {
  FocusChange,
  moveThatCounts,
  NotDoneReason,
  outcomeAfter,
  StatusNow,
  thatCount,
} from './focus-changes';
import { closedAt } from './fold';
import { Task } from './task';

/**
 * The week of focus blocks, as the server plans it and as a day shows it
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * The types are the wire shape of `GET /api/focus-weeks`. A time is a local `HH:mm` and never an
 * instant, so 18:00 stays 18:00 in a week with a clock change.
 */

/** Monday first, spelled as the server spells them. */
export const WEEKDAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export interface Topic {
  readonly id: string;
  readonly name: string;
  /** False when it is paused. */
  readonly active: boolean;
  /** It is still here for the blocks it had. It is never active. */
  readonly removed: boolean;
  readonly whenMissed: 'RESCHEDULE' | 'LAPSE';
  /** Which open tasks its blocks show. */
  readonly shows: 'NONE' | 'CONTEXT' | 'REST';
  /** Set only when it shows the tasks of one context. */
  readonly context: string | null;
  readonly givesWay: boolean;
  /** What to do in a block. A block shows one of them. */
  readonly ideas: readonly string[];
  /** Its blocks in the base week, in no particular order. The dated ones are in {@link FocusWeeks}. */
  readonly definitions: readonly BlockDefinition[];
}

/** One block of the base week. Has either a start or a label. Only a label may have a reminder time. */
export interface BlockDefinition {
  readonly id: string;
  readonly weekday: Weekday;
  readonly minutes: number;
  readonly start: string | null;
  readonly label: string | null;
  readonly reminder: string | null;
  readonly links: BlockLinks;
}

/**
 * What the blocks of a definition may do for others. The ids are of topics and definitions, never of dated
 * blocks. The app cannot change them: they come from a file.
 */
export interface BlockLinks {
  /** Another topic. A block that is done may replace the first open block of that topic. */
  readonly countsFor: string | null;
  /** The definitions whose blocks it may replace. */
  readonly standsInFor: readonly string[];
  /** The other one of a pair that may swap their topics for a week. */
  readonly swapsWith: string | null;
}

export const NO_LINKS: BlockLinks = { countsFor: null, standsInFor: [], swapsWith: null };

export interface FixedHours {
  readonly id: string;
  readonly weekday: Weekday;
  readonly from: string;
  readonly to: string;
  readonly name: string;
}

/** Has either a start or a label. Only a label may have a reminder time. */
export interface FocusBlock {
  readonly id: string;
  readonly definitionId: string;
  readonly topicId: string;
  readonly day: IsoDate;
  readonly minutes: number;
  readonly start: string | null;
  readonly label: string | null;
  readonly reminder: string | null;
}

/** A moment of the base week that a block may move to. `freeMoments` says when it is free. */
export interface AllowedMoment {
  readonly id: string;
  readonly weekday: Weekday;
  readonly start: string;
  /** The only topic it is for, or null when it is for every topic. */
  readonly topicId: string | null;
  /** The longest block that may go there, or null when any may. */
  readonly maxMinutes: number | null;
  readonly costsFreeTime: boolean;
  /** Fixed hours do not make it taken, such as sport in a lunch break. */
  readonly duringFixedHours: boolean;
}

/** A day on which Focus asks nothing. {@link blocksNow} says which blocks it hides. */
export interface DayOff {
  readonly day: IsoDate;
  /** When it was turned off, by the clock of that device, as an ISO-8601 instant. */
  readonly since: string;
}

export interface FocusWeeks {
  /** The first day of the two weeks below. */
  readonly monday: IsoDate;
  /** Which base week this is. Null when it was stored before the server sent one. */
  readonly revision: string | null;
  /** Highest priority first. */
  readonly topics: readonly Topic[];
  readonly fixedHours: readonly FixedHours[];
  readonly allowedMoments: readonly AllowedMoment[];
  readonly daysOff: readonly DayOff[];
  readonly blocks: readonly FocusBlock[];
  /** What was done to the blocks above, in no particular order. */
  readonly changes: readonly FocusChange[];
}

const DAYS_HELD = 14;

/** Whether these weeks say anything about this day. A device that was offline too long holds old ones. */
export function covers(weeks: FocusWeeks, day: IsoDate): boolean {
  const offset = daysUntil(weeks.monday, day);
  return offset >= 0 && offset < DAYS_HELD;
}

export function isDayOff(weeks: FocusWeeks, day: IsoDate): boolean {
  return weeks.daysOff.some((off) => off.day === day);
}

/** The seven days of the week this day is in, Monday first. */
export function weekOf(day: IsoDate): readonly IsoDate[] {
  const monday = addDays(day, -weekdayIndex(day));
  return WEEKDAYS.map((_, index) => addDays(monday, index));
}

/** 0 for Monday. The first of January 2024 was one. */
export function weekdayIndex(day: IsoDate): number {
  return ((daysUntil('2024-01-01', day) % 7) + 7) % 7;
}

/** Minutes since midnight. */
export type Minute = number;

export const END_OF_DAY: Minute = 24 * 60;

export function minuteOf(time: string): Minute {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** The minute this clock stands on, in the browser's own zone. */
export function minuteAt(now: Date): Minute {
  return now.getHours() * 60 + now.getMinutes();
}

/** A block with its changes applied. */
export interface BlockNow {
  /**
   * On the day and at the time it has now, with the topic and the definition it has after a swap. A block that
   * was moved has no label or reminder any more.
   */
  readonly block: FocusBlock;
  readonly topic: Topic;
  readonly status: StatusNow;
  readonly reason: NotDoneReason | null;
  /** The id of the block it counted for as well. */
  readonly replaces: string | null;
  readonly moved: boolean;
  /** The id of the block it exchanged its topic with. */
  readonly swappedWith: string | null;
  /**
   * Whether it is on a day off and asks nothing. No screen shows it and it does not count, but it still takes part in
   * replacing and swapping.
   */
  readonly hidden: boolean;
  /** The changes that made it so, in no particular order. */
  readonly changes: readonly FocusChange[];
}

/**
 * Every block of these weeks as it is now.
 *
 * What a change says about another block exists twice: here and in the back end's `BlockNow`. Every rule has a
 * file in `/focus-fixtures/together/`, which both sides run. Those about days off are in `/focus-fixtures/days-off/`.
 */
export function blocksNow(weeks: FocusWeeks): readonly BlockNow[] {
  const topics = new Map(weeks.topics.map((topic) => [topic.id, topic]));
  const counting = thatCount(weeks.changes);
  const partners = partnersAmong(weeks.blocks, counting);
  const own = weeks.blocks.map((planned) => {
    const changes = weeks.changes.filter((change) => change.blockId === planned.id);
    return { planned, changes, outcome: outcomeAfter(changes) };
  });
  const offSince = new Map(weeks.daysOff.map((off) => [off.day, off.since]));
  const replaced = new Set(own.map(({ outcome }) => outcome.replaces));

  return own.flatMap(({ planned, changes, outcome }) => {
    const partner = partners.get(planned.id);
    const { topicId, definitionId } = partner ?? planned;
    const topic = topics.get(topicId);
    if (topic === undefined) {
      return [];
    }
    const { day, start, replaces } = outcome;
    const moved = day !== null && (day !== planned.day || start !== planned.start);
    const place = moved ? { ...planned, day, start, label: null, reminder: null } : planned;
    // What you did yourself stays done.
    const byAnother = replaced.has(planned.id) && outcome.status !== 'DONE';
    const status = byAnother ? 'REPLACED' : outcome.status;
    return [
      {
        block: { ...place, topicId, definitionId },
        topic,
        status,
        reason: byAnother ? null : outcome.reason,
        replaces,
        moved,
        swappedWith: partner?.id ?? null,
        hidden: isHidden(status, offSince.get(place.day), changes),
        changes,
      },
    ];
  });
}

/**
 * A day off hides what is left undone there. A block that was moved there after the day was turned off is an ordinary
 * block, because you chose that day for it.
 */
function isHidden(
  status: StatusNow,
  offSince: string | undefined,
  changes: readonly FocusChange[],
): boolean {
  if (offSince === undefined || countsAsDone(status)) {
    return false;
  }
  const move = moveThatCounts(changes);
  return move === null || Date.parse(move.dateTime) <= Date.parse(offSince);
}

/** With whom each block swapped its topic. A block is in one swap at most, and the newest one wins. */
function partnersAmong(
  blocks: readonly FocusBlock[],
  newestFirst: readonly FocusChange[],
): ReadonlyMap<string, FocusBlock> {
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const partners = new Map<string, FocusBlock>();
  for (const { blockId, swapsWith } of newestFirst) {
    const one = byId.get(blockId);
    const other = swapsWith === null ? undefined : byId.get(swapsWith);
    if (one && other && !partners.has(one.id) && !partners.has(other.id)) {
      partners.set(one.id, other);
      partners.set(other.id, one);
    }
  }
  return partners;
}

/** Whether a block counts as done in the week: it is done, or another one counted for it. */
export function countsAsDone(status: StatusNow | 'MISSED' | 'PLANNED'): boolean {
  return status === 'DONE' || status === 'REPLACED';
}

/** Whether it is still open while its day is over. Nothing stores this. */
export function isMissed({ block, status }: BlockNow, today: IsoDate): boolean {
  return status === 'OPEN' && block.day < today;
}

/** One line of a day: background, or a block with its topic. */
export type DayEntry =
  { readonly kind: 'fixed'; readonly at: Minute; readonly hours: FixedHours } | BlockEntry;

export interface BlockEntry extends BlockNow {
  readonly kind: 'block';
  readonly at: Minute;
}

/** A day from morning to evening. A day off has no fixed hours, and no blocks that it hides. */
export function dayLine(weeks: FocusWeeks, day: IsoDate): readonly DayEntry[] {
  const weekday = WEEKDAYS[weekdayIndex(day)];
  const entries: DayEntry[] = blocksNow(weeks)
    .filter(({ block, hidden }) => block.day === day && !hidden)
    .map((now) => ({ kind: 'block', at: placeOf(now.block), ...now }));
  for (const hours of isDayOff(weeks, day) ? [] : weeks.fixedHours) {
    if (hours.weekday === weekday) {
      entries.push({ kind: 'fixed', at: minuteOf(hours.from), hours });
    }
  }
  return entries.sort((a, b) => a.at - b.at || tieBreak(a) - tieBreak(b));
}

/** How many blocks of a topic are done, out of those planned. */
export interface TopicCount {
  readonly topic: Topic;
  readonly done: number;
  readonly planned: number;
}

/** The counts over these days, highest priority first. A topic without a block then has no count. */
export function topicCounts(weeks: FocusWeeks, days: readonly IsoDate[]): readonly TopicCount[] {
  const blocks = blocksNow(weeks).filter(
    ({ block, hidden }) => days.includes(block.day) && !hidden,
  );
  return weeks.topics
    .map((topic) => {
      const own = blocks.filter((now) => now.topic === topic);
      const done = own.filter(({ status }) => countsAsDone(status)).length;
      return { topic, done, planned: own.length };
    })
    .filter((count) => count.planned > 0);
}

/**
 * At the same minute, a block without a time comes first: the end of the afternoon is before
 * whatever starts then. Fixed hours come before a block that starts with them.
 */
function tieBreak(entry: DayEntry): number {
  if (entry.kind === 'fixed') {
    return 1;
  }
  return entry.block.start === null ? 0 : 2;
}

/** Where a block stands in its day. One without a time stands at its reminder, or at the end of its part of the day. */
export function placeOf(block: FocusBlock): Minute {
  const time = block.start ?? block.reminder;
  return time === null ? endOfDayPart(block.label ?? '') : minuteOf(time);
}

const DAY_PARTS: readonly { readonly name: RegExp; readonly end: Minute }[] = [
  { name: /\bmorning\b/i, end: 12 * 60 },
  { name: /\bafternoon\b/i, end: 18 * 60 },
];

/** The evening ends with the day, and so does a label that names no part of it. */
function endOfDayPart(label: string): Minute {
  return DAY_PARTS.find((part) => part.name.test(label))?.end ?? END_OF_DAY;
}

/** How far a running block is. */
export interface Progress {
  readonly percent: number;
  readonly minutesLeft: number;
}

/** Null when the block is not running. A block without a start time never runs. */
export function progressOf(block: FocusBlock, now: Minute): Progress | null {
  if (block.start === null) {
    return null;
  }
  const done = now - minuteOf(block.start);
  if (done < 0 || done >= block.minutes) {
    return null;
  }
  return { percent: Math.round((done / block.minutes) * 100), minutesLeft: block.minutes - done };
}

/**
 * The tasks that belong to a block of this topic, in the overview's order.
 *
 * The rest leaves out every context that belongs to an active topic, except for tasks that are due.
 * Without that exception an urgent task would show nowhere on a day its topic has no block.
 *
 * `===` is enough to compare contexts: the store gives each one spelling to topics and tasks alike.
 */
export function tasksOf(
  topic: Topic,
  topics: readonly Topic[],
  tasks: readonly Task[],
  today: IsoDate,
): readonly Task[] {
  return startedWork(tasks, today).filter((task) => belongs(task, topic, topics, today));
}

/**
 * How many tasks of this block were completed during its time, by the clock of whoever ticked them off.
 *
 * A completion that was entered for another day does not count: that work was not done in this block. A
 * block without a start time has no time of its own.
 */
export function tasksDoneIn(
  block: FocusBlock,
  topic: Topic,
  topics: readonly Topic[],
  tasks: readonly Task[],
): number {
  return tasks.filter((task) => {
    const closed = closedAt(task);
    if (task.status !== 'COMPLETED' || task.completedOn !== block.day || closed === null) {
      return false;
    }
    const at = new Date(closed);
    return (
      dayOf(at) === block.day &&
      progressOf(block, minuteAt(at)) !== null &&
      belongs(task, topic, topics, block.day)
    );
  }).length;
}

function belongs(task: Task, topic: Topic, topics: readonly Topic[], today: IsoDate): boolean {
  switch (topic.shows) {
    case 'NONE':
      return false;
    case 'CONTEXT':
      return task.context === topic.context;
    case 'REST':
      return (
        isDue(task, today) ||
        !topics.some((other) => other.active && other.context === task.context)
      );
  }
}
