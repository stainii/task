import { IsoDate } from './dates';
import {
  BlockLinks,
  BlockNow,
  blocksNow,
  FocusBlock,
  FocusWeeks,
  NO_LINKS,
  placeOf,
  Topic,
  weekOf,
} from './focus';

/**
 * What a block may do for others: count for another topic, stand in for another block, or swap with its pair
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * The links are data of the base week. No rule here names a topic or a block. Only the client works this out: the
 * server takes any two blocks of one week.
 */
export interface Replacements {
  /** The other topic, with its first open block of this week. Null when the block counts for no other topic. */
  readonly countsFor: { readonly topic: Topic; readonly block: BlockNow | null } | null;
  /** The open blocks of this week that it may stand in for, in the order of the week. */
  readonly standsInFor: readonly BlockNow[];
}

const NOTHING: Replacements = { countsFor: null, standsInFor: [] };

/** Nothing for a block that already counted for another one, or that is not done. */
export function replacementsFor(weeks: FocusWeeks, target: BlockNow): Replacements {
  const isDone = target.status === 'DONE' && target.replaces === null;
  if (target.status !== 'OPEN' && !isDone) {
    return NOTHING;
  }
  const { countsFor, standsInFor } = linksOf(weeks, target.block);
  const open = othersOfTheWeek(weeks, target).filter(({ status }) => status === 'OPEN');
  const topic = weeks.topics.find(({ id, active }) => id === countsFor && active);
  const block = open.find((other) => other.topic === topic) ?? null;
  return {
    // A block that is done already has nothing to add to a topic without an open block.
    countsFor: topic === undefined || (isDone && block === null) ? null : { topic, block },
    standsInFor: open.filter((other) => standsInFor.includes(other.block.definitionId)),
  };
}

/** The other block of its pair, or null when the two cannot swap: one is closed, or both are over. */
export function swapPartnerOf(
  weeks: FocusWeeks,
  target: BlockNow,
  today: IsoDate,
): BlockNow | null {
  const { swapsWith } = linksOf(weeks, target.block);
  const partner = othersOfTheWeek(weeks, target).find(
    ({ block }) => block.definitionId === swapsWith,
  );
  if (partner === undefined) {
    return null;
  }
  const pair = [target, partner];
  return pair.every(({ status }) => status === 'OPEN') &&
    pair.some(({ block }) => block.day >= today)
    ? partner
    : null;
}

function linksOf(weeks: FocusWeeks, { definitionId }: FocusBlock): BlockLinks {
  const definitions = weeks.topics.flatMap((topic) => topic.definitions);
  return definitions.find(({ id }) => id === definitionId)?.links ?? NO_LINKS;
}

function othersOfTheWeek(weeks: FocusWeeks, { block }: BlockNow): readonly BlockNow[] {
  const days = weekOf(block.day);
  return blocksNow(weeks)
    .filter((other) => other.block.id !== block.id && days.includes(other.block.day))
    .sort((a, b) => a.block.day.localeCompare(b.block.day) || placeOf(a.block) - placeOf(b.block));
}
