import { inject, Injectable } from '@angular/core';

import { NOW } from '../clock';
import { IsoDate, today } from '../domain/dates';
import { BlockNow, minuteAt } from '../domain/focus';
import {
  blockChange,
  BlockOutcome,
  FocusChange,
  NotDoneReason,
  undoChange,
} from '../domain/focus-changes';
import { FreeMoment, freeMoments } from '../domain/free-moments';
import { LocalStore } from '../store/local-store';
import { SyncService } from '../sync/sync';
import { Toasts, ToastOffer } from './toasts';
import { momentLabel } from './wording';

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
  private readonly now = inject(NOW);

  /** Ticks off a block, and none of its tasks. */
  finish(target: BlockNow): Promise<void> {
    return this.act(target, { status: 'DONE' }, `Done — ${target.topic.name}`);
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

  /** Says that a block will not be done. When its topic wants that, it offers the first free moment. */
  async skip(target: BlockNow, reason: NotDoneReason | null): Promise<void> {
    const fields = { status: 'NOT_DONE', reason } as const;
    const said = `Not done — ${target.topic.name}`;
    if (target.topic.whenMissed === 'LAPSE') {
      return this.act(target, fields, said);
    }
    const free = await this.firstFree(target);
    if (free === undefined) {
      return this.act(target, fields, `${said}. No free moment is left this week.`);
    }
    const cost = free.costsFreeTime ? ', which costs free time' : '';
    const offered = `First free moment: ${momentLabel(free.day, free.start)}${cost}.`;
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
    { block, topic, changes }: BlockNow,
    fields: Partial<BlockOutcome>,
    said: string,
    offer?: (change: FocusChange) => ToastOffer,
  ): Promise<void> {
    const record = (change: FocusChange) =>
      this.sync.recordFocusChange({ change, topic: topic.name, day: block.day });
    const change = blockChange(block.id, fields, changes, this.now());
    await record(change);
    this.toasts.offerUndo(said, () => record(undoChange(change, this.now())), {
      offer: offer?.(change),
    });
  }
}
