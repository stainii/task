import { IsoDate } from './dates';
import {
  DayEntry,
  dayLine,
  END_OF_DAY,
  FixedHours,
  FocusBlock,
  FocusWeeks,
  isMissed,
  Minute,
  minuteOf,
  Topic,
} from './focus';

/**
 * A week of focus blocks seen as a whole: by topic, and by hour
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 */

/** What a week says about a block. *Missed* is an open block whose day is over; nothing stores it. */
export type BlockState = 'DONE' | 'REPLACED' | 'NOT_DONE' | 'MISSED' | 'PLANNED';

export interface WeekBlock {
  readonly block: FocusBlock;
  readonly topic: Topic;
  readonly state: BlockState;
}

export interface TopicDay {
  readonly day: IsoDate;
  /** From morning to evening. */
  readonly blocks: readonly WeekBlock[];
}

export interface TopicRow {
  readonly topic: Topic;
  readonly done: number;
  readonly planned: number;
  readonly days: readonly TopicDay[];
}

/** Every topic, highest priority first. One without a block these days has a row as well, unless it was removed. */
export function weekRows(
  weeks: FocusWeeks,
  days: readonly IsoDate[],
  today: IsoDate,
): readonly TopicRow[] {
  const week = days.map((day) => ({ day, blocks: blocksOf(dayLine(weeks, day), today) }));
  const rows = weeks.topics.map((topic) => {
    const own = week.map(({ day, blocks }) => ({
      day,
      blocks: blocks.filter((block) => block.topic === topic),
    }));
    const blocks = own.flatMap((day) => day.blocks);
    return {
      topic,
      done: blocks.filter(({ state }) => state === 'DONE' || state === 'REPLACED').length,
      planned: blocks.length,
      days: own,
    };
  });
  return rows.filter(({ topic, planned }) => !topic.removed || planned > 0);
}

function blocksOf(entries: readonly DayEntry[], today: IsoDate): readonly WeekBlock[] {
  return entries.flatMap((entry) => {
    if (entry.kind === 'fixed') {
      return [];
    }
    const { block, topic, status } = entry;
    const state = status !== 'OPEN' ? status : isMissed(entry, today) ? 'MISSED' : 'PLANNED';
    return [{ block, topic, state }];
  });
}

interface Span {
  readonly from: Minute;
  readonly to: Minute;
}

export interface TimedHours extends Span {
  readonly kind: 'fixed';
  readonly hours: FixedHours;
}

export interface TimedBlock extends WeekBlock, Span {
  readonly kind: 'block';
  /** Its place among the blocks it overlaps with, from the left. */
  readonly lane: number;
  readonly lanes: number;
}

export interface ScheduleDay {
  readonly day: IsoDate;
  /** From morning to evening. */
  readonly timed: readonly (TimedHours | TimedBlock)[];
  /** The blocks that have a label and no hour. */
  readonly untimed: readonly WeekBlock[];
}

/** The hours it spans are whole ones. */
export interface HourSchedule extends Span {
  readonly days: readonly ScheduleDay[];
}

export const HOUR: Minute = 60;

/** What an empty schedule shows. */
const WORKING_DAY: Span = { from: 8 * HOUR, to: 18 * HOUR };

export function hourSchedule(
  weeks: FocusWeeks,
  days: readonly IsoDate[],
  today: IsoDate,
): HourSchedule {
  const schedule = days.map((day) => scheduleDay(day, dayLine(weeks, day), today));
  const spans = schedule.flatMap((day) => day.timed);
  if (spans.length === 0) {
    return { ...WORKING_DAY, days: schedule };
  }
  return {
    from: Math.floor(Math.min(...spans.map((span) => span.from)) / HOUR) * HOUR,
    to: Math.ceil(Math.max(...spans.map((span) => span.to)) / HOUR) * HOUR,
    days: schedule,
  };
}

function scheduleDay(day: IsoDate, entries: readonly DayEntry[], today: IsoDate): ScheduleDay {
  const blocks = blocksOf(entries, today);
  const fixed = entries.flatMap((entry): TimedHours[] => {
    if (entry.kind !== 'fixed') {
      return [];
    }
    const { hours } = entry;
    return [{ kind: 'fixed', hours, from: minuteOf(hours.from), to: minuteOf(hours.to) }];
  });
  return {
    day,
    timed: [...fixed, ...inLanes(blocks)].sort((a, b) => a.from - b.from),
    untimed: blocks.filter(({ block }) => block.start === null),
  };
}

/**
 * Gives each block the first lane that is free at its start. Blocks that overlap, directly or through
 * another block, get the same number of lanes, so their widths match.
 */
function inLanes(blocks: readonly WeekBlock[]): readonly TimedBlock[] {
  const placed: TimedBlock[] = [];
  let group: Omit<TimedBlock, 'lanes'>[] = [];
  let laneEnds: Minute[] = [];

  const closeGroup = () => {
    placed.push(...group.map((block) => ({ ...block, lanes: laneEnds.length })));
    group = [];
    laneEnds = [];
  };

  for (const entry of blocks) {
    if (entry.block.start === null) {
      continue;
    }
    const from = minuteOf(entry.block.start);
    const to = Math.min(from + entry.block.minutes, END_OF_DAY);
    if (laneEnds.every((end) => end <= from)) {
      closeGroup();
    }
    const free = laneEnds.findIndex((end) => end <= from);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = to;
    group.push({ ...entry, kind: 'block', from, to, lane });
  }
  closeGroup();
  return placed;
}
