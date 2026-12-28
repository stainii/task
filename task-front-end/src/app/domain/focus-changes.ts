import { IsoDate } from './dates';

/**
 * What the user did to a focus block, and what that makes of it
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * A change follows the rules of a task patch, but is not one. {@link statusAfter} exists twice: here and
 * in `BlockStatus.java`. Every rule has a file in `/focus-fixtures/`, which both sides run.
 */

export type BlockStatus = 'OPEN' | 'DONE';

/** The wire shape, in both directions. It has a status or it voids another change, never both. */
export interface FocusChange {
  /** Minted here, so a change that is sent twice is still one change. */
  readonly id: string;
  readonly blockId: string;
  /** This device's clock, as an ISO-8601 instant. */
  readonly dateTime: string;
  readonly status: BlockStatus | null;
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
 * Applies all changes of one block, in whatever order they arrived.
 *
 * It walks from the newest to the oldest. A void only removes a change that came before it, so by the
 * time a change is reached, everything that could void it has been seen.
 */
export function statusAfter(changes: readonly FocusChange[]): BlockStatus {
  const voided = new Set<string>();
  for (const change of [...changes].sort(newestFirst)) {
    if (voided.has(change.id)) {
      continue;
    }
    if (change.status !== null) {
      return change.status;
    }
    if (change.voids !== null) {
      voided.add(change.voids);
    }
  }
  return 'OPEN';
}

function newestFirst(a: FocusChange, b: FocusChange): number {
  return (
    Date.parse(b.dateTime) - Date.parse(a.dateTime) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  );
}

export function doneChange(blockId: string, now: Date): FocusChange {
  return {
    id: crypto.randomUUID(),
    blockId,
    dateTime: now.toISOString(),
    status: 'DONE',
    voids: null,
  };
}

/** Stamped after the change it voids, for the reason `undoPatch` gives. */
export function undoChange(change: FocusChange, now: Date): FocusChange {
  const stamp = Math.max(now.getTime(), Date.parse(change.dateTime) + 1);
  return {
    id: crypto.randomUUID(),
    blockId: change.blockId,
    dateTime: new Date(stamp).toISOString(),
    status: null,
    voids: change.id,
  };
}
