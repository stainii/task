import { IsoDate } from './dates';
import {
  BlockNow,
  blocksNow,
  END_OF_DAY,
  FocusWeeks,
  isDayOff,
  Minute,
  minuteOf,
  WEEKDAYS,
  weekOf,
} from './focus';

/**
 * Where a block may move to
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * Only the client works this out, from the week it holds. The server does not check that a moment is free.
 */
export interface FreeMoment {
  readonly day: IsoDate;
  readonly start: string;
  readonly costsFreeTime: boolean;
}

/**
 * The moments of the base week that are still to come in the week of this block, earliest first.
 *
 * A moment is free when no other block and no fixed hour is there. A block that is not done or
 * replaced takes no time.
 * One without a start time has no hour to be in the way. A day off has no free moments.
 */
export function freeMoments(
  weeks: FocusWeeks,
  moving: BlockNow,
  today: IsoDate,
  now: Minute,
): readonly FreeMoment[] {
  const { id, minutes } = moving.block;
  const others = blocksNow(weeks).filter(
    ({ block, status }) => block.id !== id && status !== 'NOT_DONE' && status !== 'REPLACED',
  );
  const days = weekOf(moving.block.day);

  const free = new Map<string, FreeMoment>();
  for (const allowed of weeks.allowedMoments) {
    const day = days[WEEKDAYS.indexOf(allowed.weekday)];
    const { start, costsFreeTime } = allowed;
    const from = minuteOf(start);
    const overlaps = (otherFrom: Minute, otherTo: Minute) =>
      otherFrom < from + minutes && from < otherTo;

    const suits =
      (allowed.topicId === null || allowed.topicId === moving.block.topicId) &&
      (allowed.maxMinutes === null || minutes <= allowed.maxMinutes);
    const takenByBlock = others.some(
      ({ block }) =>
        block.day === day &&
        block.start !== null &&
        overlaps(minuteOf(block.start), minuteOf(block.start) + block.minutes),
    );
    const takenByFixedHours =
      !allowed.duringFixedHours &&
      weeks.fixedHours.some(
        (hours) =>
          hours.weekday === allowed.weekday && overlaps(minuteOf(hours.from), minuteOf(hours.to)),
      );

    if (
      suits &&
      !isDayOff(weeks, day) &&
      !takenByBlock &&
      !takenByFixedHours &&
      whyNotTo(moving, { day, start }, today, now) === null
    ) {
      // Two allowed moments may share a time, one of them for this topic only. The cost is said either way.
      const key = `${day} ${start}`;
      free.set(key, {
        day,
        start,
        costsFreeTime: costsFreeTime || (free.get(key)?.costsFreeTime ?? false),
      });
    }
  }
  return [...free.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, moment]) => moment);
}

/** The days a block can still move to: what is left of its own week. */
export function daysLeft(moving: BlockNow, today: IsoDate): readonly IsoDate[] {
  return weekOf(moving.block.day).filter((day) => day >= today);
}

export type WhyNot = 'NO_TIME' | 'OVER' | 'PAST_MIDNIGHT' | 'THERE_ALREADY';

/** Why a block cannot move there, or null when it can. An overlap is no reason: the user may choose one. */
export function whyNotTo(
  moving: BlockNow,
  to: { readonly day: IsoDate; readonly start: string },
  today: IsoDate,
  now: Minute,
): WhyNot | null {
  if (to.start === '') {
    return 'NO_TIME';
  }
  const from = minuteOf(to.start);
  if (to.day < today || (to.day === today && from < now)) {
    return 'OVER';
  }
  if (from + moving.block.minutes > END_OF_DAY) {
    return 'PAST_MIDNIGHT';
  }
  return to.day === moving.block.day && to.start === moving.block.start ? 'THERE_ALREADY' : null;
}
