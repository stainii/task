import { IsoDate } from './dates';

/**
 * What the user did to a focus block, and what that makes of it
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * A change follows the rules of a task patch, but is not one. {@link outcomeAfter} exists twice: here and
 * in `BlockOutcome.java`. Every rule has a file in `/focus-fixtures/`, which both sides run.
 */

export type BlockStatus = 'OPEN' | 'DONE' | 'NOT_DONE';

/**
 * *Replaced* is a block that another one counted for. No change sets it: it follows from the change on that other
 * block, so `blocksNow` works it out.
 */
export type StatusNow = BlockStatus | 'REPLACED';

/** The reasons the user can pick for a block that is not done. */
export type PickedReason = 'FAMILY' | 'SOMETHING_ELSE' | 'NOT_IN_THE_MOOD';

/** The last one is given by the card about tasks that are due today, and by nothing else. */
export type NotDoneReason = PickedReason | 'TASKS_DUE_TODAY';

/** What a change sets on its block, and what a block looks like with all its changes applied. */
interface Fields<Status> {
  readonly status: Status;
  /** Why it is not done. Only with that status, and even then optional. */
  readonly reason: NotDoneReason | null;
  /** Where it moves to. Always together with `start`. */
  readonly day: IsoDate | null;
  readonly start: string | null;
  /** The other block that it counts for as well. Only with the status `DONE`. */
  readonly replaces: string | null;
}

/** A `day` of null means that the block is where it was planned. */
export type BlockOutcome = Fields<BlockStatus>;

/** The wire shape, in both directions. It sets something or it voids another change, never both. */
export interface FocusChange extends Fields<BlockStatus | null> {
  /** Minted here, so a change that is sent twice is still one change. */
  readonly id: string;
  readonly blockId: string;
  /** This device's clock, as an ISO-8601 instant. */
  readonly dateTime: string;
  /** The other block that it exchanges its topic with. */
  readonly swapsWith: string | null;
  readonly voids: string | null;
}

/**
 * A change that waits to be sent, with the words to speak about it. By the time the server refuses it,
 * its block may be gone from this device.
 */
export interface QueuedFocusChange {
  readonly change: FocusChange;
  readonly topic: string;
  readonly day: IsoDate;
}

/** A change the server refused. */
export interface RefusedFocusChange extends QueuedFocusChange {
  /** The HTTP status. */
  readonly status: number;
}

/**
 * The changes that set something and were not undone, newest first.
 *
 * It walks from the newest to the oldest. A void only removes an earlier change, so this order meets the
 * void first.
 */
export function thatCount(changes: readonly FocusChange[]): readonly FocusChange[] {
  const voided = new Set<string>();
  return [...changes].sort(newestFirst).filter((change) => {
    if (voided.has(change.id)) {
      return false;
    }
    if (change.voids !== null) {
      voided.add(change.voids);
    }
    return change.voids === null;
  });
}

/**
 * Applies all changes of one block, in whatever order they arrived. The newest status wins, and so does the
 * newest move.
 */
export function outcomeAfter(changes: readonly FocusChange[]): BlockOutcome {
  const counting = thatCount(changes);
  const status = counting.find((change) => change.status !== null);
  const move = counting.find(isMove);
  return {
    status: status?.status ?? 'OPEN',
    reason: status?.reason ?? null,
    day: move?.day ?? null,
    start: move?.start ?? null,
    replaces: status?.replaces ?? null,
  };
}

/** The newest move of a block that counts. Null when the block is where it was planned. */
export function moveThatCounts(changes: readonly FocusChange[]): FocusChange | null {
  return thatCount(changes).find(isMove) ?? null;
}

function isMove(change: FocusChange): boolean {
  return change.day !== null;
}

function newestFirst(a: FocusChange, b: FocusChange): number {
  return (
    Date.parse(b.dateTime) - Date.parse(a.dateTime) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  );
}

/** What an act may set on a block. */
export type ChangeFields = Partial<BlockOutcome & Pick<FocusChange, 'swapsWith'>>;

/**
 * A change that sets these fields. It is stamped after the `earlier` changes of its block, because one of
 * them may come from a device whose clock is ahead. What the user does now has to win.
 */
export function blockChange(
  blockId: string,
  fields: ChangeFields,
  earlier: readonly FocusChange[],
  now: Date,
): FocusChange {
  return {
    id: crypto.randomUUID(),
    blockId,
    dateTime: stampAfter(earlier, now),
    status: null,
    reason: null,
    day: null,
    start: null,
    replaces: null,
    swapsWith: null,
    ...fields,
    voids: null,
  };
}

/** Stamped after the change it voids, for the reason `undoPatch` gives. */
export function undoChange(change: FocusChange, now: Date): FocusChange {
  return {
    id: crypto.randomUUID(),
    blockId: change.blockId,
    dateTime: stampAfter([change], now),
    status: null,
    reason: null,
    day: null,
    start: null,
    replaces: null,
    swapsWith: null,
    voids: change.id,
  };
}

function stampAfter(changes: readonly FocusChange[], now: Date): string {
  const stamps = changes.map((change) => Date.parse(change.dateTime) + 1);
  return new Date(Math.max(now.getTime(), ...stamps)).toISOString();
}
