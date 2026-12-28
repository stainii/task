import { inject, Injectable } from '@angular/core';

import { NOW } from '../clock';
import { IsoDate, today } from '../domain/dates';
import { completePatch, undoPatch } from '../domain/patches';
import { Task, TaskPatch } from '../domain/task';
import { SyncService } from '../sync/sync';
import { Confirms } from './confirms';
import { Toasts } from './toasts';

/**
 * The toast behind a completion made **in place** (issue #83, variant A): Undo, plus a *change day*
 * row that moves `completedOn` within the horizon — the *"oh wait, that was yesterday"* path a silent
 * swipe or a plain Complete tap would otherwise leave no way back from.
 *
 * One service, because the overview and a focus block both complete a task this way, and the toast is
 * the only place where its day can be corrected.
 */
@Injectable({ providedIn: 'root' })
export class CompletionToast {
  private readonly sync = inject(SyncService);
  private readonly toasts = inject(Toasts);
  private readonly confirms = inject(Confirms);
  private readonly now = inject(NOW);

  /**
   * `completion` is the patch Undo names, and `on` the day it filed. A correction replaces both, so
   * each re-show closes over the new pair.
   */
  offer(task: Task, completion: TaskPatch, on: IsoDate): void {
    this.toasts.offerUndo(
      `Completed — ${task.name}`,
      () => this.sync.record(undoPatch(completion, this.now())),
      {
        on,
        today: today(this.now()),
        changeDay: (to) => void this.changeDay(task, completion, to),
        pickDay: () => void this.pickDay(task, completion),
      },
    );
  }

  /**
   * Moves a just-made completion's date. ADR-0018 makes the correction **undo-then-recomplete**: a
   * patch id is an idempotency key (`local-store.ts`), so the original cannot be rewritten in place,
   * and ADR-0011 folds the fresh `completedOn` by last-writer-wins. The new toast re-arms the
   * horizon around the recompletion, which a further correction or an Undo then names — a knowing
   * consequence of the idempotency constraint, recorded in ADR-0014's amendment.
   */
  private async changeDay(task: Task, completion: TaskPatch, on: IsoDate): Promise<void> {
    await this.sync.record(undoPatch(completion, this.now()));
    const recompleted = completePatch(task, this.now(), on);
    await this.sync.record(recompleted);
    this.offer(task, recompleted, on);
  }

  /** *Another day…* — the shell's one confirm collects the date, then the same recomplete. */
  private async pickDay(task: Task, completion: TaskPatch): Promise<void> {
    const on = await this.confirms.ask(task.name, today(this.now()));
    if (on !== null) {
      await this.changeDay(task, completion, on);
    }
  }
}
