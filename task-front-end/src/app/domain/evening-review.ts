import { addDays, IsoDate } from './dates';
import { BlockNow, blocksNow, FocusWeeks, Minute, minuteOf, weekOf } from './focus';

/**
 * The review of the blocks that were not ticked off
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * The server uses the same time and the same rule for its 21:00 push.
 */
const REVIEW_STARTS: Minute = 21 * 60;

/**
 * The blocks that the review of this day asks about, in the order of the day: the open ones that are over
 * when it starts. A block with only a label has no end before its day is over, so it is not asked about. Neither is one
 * that a day off hides.
 *
 * This rule exists twice: here and in the back end's `FocusBlock`. Both sides run `/focus-fixtures/review/`.
 */
export function blocksToReview(weeks: FocusWeeks, evening: IsoDate): readonly BlockNow[] {
  return blocksNow(weeks)
    .filter(
      ({ block, status, hidden }) =>
        status === 'OPEN' &&
        !hidden &&
        block.day === evening &&
        block.start !== null &&
        minuteOf(block.start) + block.minutes <= REVIEW_STARTS,
    )
    .sort((a, b) => startOf(a) - startOf(b));
}

/** Whether the review of today has started. */
export function reviewHasStarted(now: Minute): boolean {
  return now >= REVIEW_STARTS;
}

/**
 * The day the review is about: today from 21:00, and yesterday before that. So the review does not empty at
 * midnight, and a tap on last night's push still opens it in the morning.
 *
 * Null when that day was in another week. Its blocks can no longer be ticked off or moved.
 */
export function eveningToReview(today: IsoDate, now: Minute): IsoDate | null {
  const evening = reviewHasStarted(now) ? today : addDays(today, -1);
  return weekOf(today).includes(evening) ? evening : null;
}

function startOf({ block }: BlockNow): Minute {
  return minuteOf(block.start ?? '00:00');
}
