import { inject, Injectable } from '@angular/core';

import { NOW } from '../clock';
import { replacementsFor } from '../domain/block-links';
import { IsoDate, today } from '../domain/dates';
import { Clearing } from '../domain/due-today';
import { BlockNow, minuteAt } from '../domain/focus';
import {
  blockChange,
  ChangeFields,
  FocusChange,
  NotDoneReason,
  thatCount,
  undoChange,
} from '../domain/focus-changes';
import { FreeMoment, freeMoments } from '../domain/free-moments';
import { LocalStore } from '../store/local-store';
import { SyncService } from '../sync/sync';
import { BlockSheets } from './block-sheets';
import { Toasts, ToastOffer } from './toasts';
import { blockName, freeMomentLabel, momentLabel, weekLabel } from './wording';

/**
 * What the user does to a focus block. Each act is one focus change, with an Undo in the corner.
 *
 * It is one service, because the Focus screen, the sheet and the evening review all tick off a block.
 */
@Injectable({ providedIn: 'root' })
export class BlockActs {
  private readonly sync = inject(SyncService);
  private readonly store = inject(LocalStore);
  private readonly toasts = inject(Toasts);
  private readonly sheets = inject(BlockSheets);
  private readonly now = inject(NOW);

  /** Ticks off a block, and none of its tasks. */
  async finish(target: BlockNow): Promise<void> {
    const weeks = await this.store.focusWeeks();
    const found = weeks === null ? null : replacementsFor(weeks, target);
    const mayReplace = !!found && (!!found.countsFor?.block || found.standsInFor.length > 0);
    return this.act(
      target,
      { status: 'DONE' },
      `Done — ${target.topic.name}`,
      mayReplace
        ? () => ({ label: 'Counts for…', take: () => this.sheets.open(target.block.id) })
        : undefined,
    );
  }

  /** Ticks off a block that counts for another one as well. It is one change, so one undo restores both. */
  finishFor(target: BlockNow, other: BlockNow): Promise<void> {
    return this.act(
      target,
      { status: 'DONE', replaces: other.block.id },
      `Done — ${target.topic.name}. Counts for ${blockName(other)}.`,
    );
  }

  /**
   * Exchanges the topics of two blocks, for their week. When they are swapped already it takes that back, so the
   * same tap goes both ways.
   */
  async swap(target: BlockNow, partner: BlockNow): Promise<void> {
    const pair = [target, partner];
    const swaps = pair
      .flatMap(({ changes }) => thatCount(changes))
      .filter(({ blockId, swapsWith }) =>
        pair.every(({ block }) => block.id === blockId || block.id === swapsWith),
      );
    const now = this.now();
    const changes =
      target.swappedWith === partner.block.id
        ? swaps.map((swap) => undoChange(swap, now))
        : [
            blockChange(
              target.block.id,
              { swapsWith: partner.block.id },
              pair.flatMap((one) => one.changes),
              now,
            ),
          ];
    await this.record(target, changes);
    this.toasts.offerUndo(`Swapped — ${target.topic.name} and ${partner.topic.name}`, () =>
      this.undo(target, changes),
    );
  }

  reopen(target: BlockNow): Promise<void> {
    return this.act(target, { status: 'OPEN' }, `Open again — ${target.topic.name}`);
  }

  /** A block that was not done is open again after a move. */
  move(target: BlockNow, to: { readonly day: IsoDate; readonly start: string }): Promise<void> {
    const { day, start } = to;
    return this.act(
      target,
      target.status === 'OPEN' ? { day, start } : { status: 'OPEN', day, start },
      `Moved — ${target.topic.name}, ${momentLabel(day, start)}`,
    );
  }

  /** Makes room for the tasks that are due today, in the way the card said before the tap. */
  clear({ target, to }: Clearing): Promise<void> {
    return to === null
      ? this.act(
          target,
          { status: 'NOT_DONE', reason: 'TASKS_DUE_TODAY' },
          `Not done — ${target.topic.name}`,
        )
      : this.move(target, to);
  }

  /** Says that a block will not be done. When its topic wants that, it offers the first free moment. */
  async skip(target: BlockNow, reason: NotDoneReason | null): Promise<void> {
    const fields = { status: 'NOT_DONE', reason } as const;
    const said = `Not done — ${target.topic.name}`;
    if (target.topic.whenMissed === 'LAPSE') {
      return this.act(target, fields, said);
    }
    const free = await this.firstFree(target);
    if (free === undefined) {
      const week = weekLabel(target.block.day, today(this.now()));
      return this.act(target, fields, `${said}. No free moment is left ${week}.`);
    }
    const offered = `First free moment: ${freeMomentLabel(free)}.`;
    return this.act(target, fields, `${said}. ${offered}`, (skipped) => ({
      label: 'Move there',
      take: () => {
        const changes = [...target.changes, skipped];
        void this.move({ ...target, ...fields, changes }, free);
      },
    }));
  }

  private async firstFree(target: BlockNow): Promise<FreeMoment | undefined> {
    const weeks = await this.store.focusWeeks();
    const now = this.now();
    return weeks === null ? undefined : freeMoments(weeks, target, today(now), minuteAt(now))[0];
  }

  private async act(
    target: BlockNow,
    fields: ChangeFields,
    said: string,
    offer?: (change: FocusChange) => ToastOffer,
  ): Promise<void> {
    const change = blockChange(target.block.id, fields, target.changes, this.now());
    await this.record(target, [change]);
    this.toasts.offerUndo(said, () => this.undo(target, [change]), { offer: offer?.(change) });
  }

  private undo(target: BlockNow, changes: readonly FocusChange[]): Promise<void> {
    return this.record(
      target,
      changes.map((change) => undoChange(change, this.now())),
    );
  }

  private async record({ block, topic }: BlockNow, changes: readonly FocusChange[]): Promise<void> {
    for (const change of changes) {
      await this.sync.recordFocusChange({ change, topic: topic.name, day: block.day });
    }
  }
}
