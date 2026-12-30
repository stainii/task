import { startedWork } from './bands';
import { IsoDate, today as dayOf } from './dates';
import {
  BlockNow,
  blocksNow,
  END_OF_DAY,
  FocusWeeks,
  isDayOff,
  Minute,
  minuteOf,
  placeOf,
  Topic,
} from './focus';
import { moveThatCounts } from './focus-changes';
import { FreeMoment, freeMoments } from './free-moments';
import { Task } from './task';

/**
 * Room for the tasks that are due today
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * Only the client works this out, from the tasks and the week it holds.
 */
export interface Clearing {
  readonly target: BlockNow;
  /** Where the block moves to. Null when it becomes not done instead. */
  readonly to: FreeMoment | null;
}

/**
 * The tasks that ask for time: due today, in the overview's order. There are none while a tasks block of today is
 * left, or when today is off. An overdue task does not ask, because it would ask every day.
 */
export function tasksAskingForTime(
  weeks: FocusWeeks,
  tasks: readonly Task[],
  today: IsoDate,
  now: Minute,
): readonly Task[] {
  if (isDayOff(weeks, today)) {
    return [];
  }
  const tasksBlockLeft = openToday(weeks, today).some(
    ({ block, topic }) =>
      topic.shows === 'REST' &&
      (block.start === null ? END_OF_DAY : minuteOf(block.start) + block.minutes) > now,
  );
  return tasksBlockLeft ? [] : startedWork(tasks, today).filter((task) => task.dueDate === today);
}

/**
 * The block of today to clear first: still to come, of the topic with the lowest priority that gives way. Null when
 * there is none.
 *
 * A block that was moved today is not offered. The user just chose its place, and clearing could go back and forth
 * between two moments of today.
 */
export function firstToClear(weeks: FocusWeeks, today: IsoDate, now: Minute): Clearing | null {
  const priority = ({ topic }: { readonly topic: Topic }) => weeks.topics.indexOf(topic);
  const [target] = openToday(weeks, today)
    .filter((one) => one.topic.givesWay && placeOf(one.block) > now && !movedOn(one, today))
    .sort((a, b) => priority(b) - priority(a) || placeOf(a.block) - placeOf(b.block));
  if (target === undefined) {
    return null;
  }
  const free =
    target.topic.whenMissed === 'RESCHEDULE' ? freeMoments(weeks, target, today, now) : [];
  return { target, to: free[0] ?? null };
}

function openToday(weeks: FocusWeeks, today: IsoDate): readonly BlockNow[] {
  return blocksNow(weeks).filter(({ block, status }) => status === 'OPEN' && block.day === today);
}

function movedOn({ changes }: BlockNow, day: IsoDate): boolean {
  const move = moveThatCounts(changes);
  return move !== null && dayOf(new Date(move.dateTime)) === day;
}
