import { A11yModule } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';

import { IsoDate } from '../domain/dates';
import { Replacements, replacementsFor } from '../domain/block-links';
import {
  BlockNow,
  blocksNow,
  countsAsDone,
  FocusWeeks,
  isMissed,
  weekdayIndex,
} from '../domain/focus';
import { NotDoneReason } from '../domain/focus-changes';
import { daysLeft, FreeMoment, freeMoments, WhyNot, whyNotTo } from '../domain/free-moments';
import { LocalStore } from '../store/local-store';
import { BlockActs } from './block-acts';
import { BlockIdea } from './block-idea';
import { BlockSheets } from './block-sheets';
import { focusScreen } from './focus-screen';
import { MomentList } from './moment-list';
import { NotDoneReasons } from './not-done-reasons';
import {
  blockName,
  dateLabel,
  durationLabel,
  REASON_LABELS,
  swapOffer,
  weekdayName,
  weekLabel,
} from './wording';

const WHY_NOT_WORDS: Record<WhyNot, string> = {
  NO_TIME: 'Pick a time first.',
  OVER: 'That moment is over.',
  PAST_MIDNIGHT: 'The block would go past midnight.',
  THERE_ALREADY: 'The block is there already.',
};

/**
 * What you can do with one block: done, move it, or not do it
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * It reads the store itself, like the screens under it. So it stays right when another device changes the
 * week, or when a moment passes.
 */
@Component({
  selector: 'app-block-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, BlockIdea, MomentList, NotDoneReasons],
  templateUrl: './block-sheet.html',
  styleUrl: './block-sheet.css',
})
export class BlockSheet {
  private readonly store = inject(LocalStore);
  private readonly acts = inject(BlockActs);
  private readonly sheets = inject(BlockSheets);

  readonly blockId = input.required<string>();

  /** Undefined until the store has answered. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);

  private readonly screen = focusScreen(async () => {
    this.weeks.set(await this.store.focusWeeks());
  });

  private readonly all = computed(() => {
    const weeks = this.weeks();
    return weeks ? blocksNow(weeks) : [];
  });

  /** Undefined until the store has answered, and null when the block is gone. */
  protected readonly target = computed<BlockNow | null | undefined>(() =>
    this.weeks() === undefined
      ? undefined
      : (this.all().find(({ block }) => block.id === this.blockId()) ?? null),
  );

  /** The block that counted for this one. */
  protected readonly replacedBy = computed(() =>
    this.target()?.status === 'REPLACED'
      ? this.all().find(({ replaces }) => replaces === this.blockId())
      : undefined,
  );

  /** What it may count for when it is done. Null when there is nothing to offer. */
  protected readonly replacements = computed<Replacements | null>(() => {
    const weeks = this.weeks();
    const target = this.target();
    if (!weeks || !target) {
      return null;
    }
    const found = replacementsFor(weeks, target);
    return found.countsFor === null && found.standsInFor.length === 0 ? null : found;
  });

  /** The other block of its pair, with the words on the button. */
  protected readonly swap = computed(() => {
    const weeks = this.weeks();
    const target = this.target();
    return weeks && target ? swapOffer(weeks, target, this.screen.today()) : null;
  });

  /** `this week` or `next week`: the week of this block. */
  protected readonly week = computed(() => {
    const day = this.target()?.block.day;
    return day === undefined ? '' : weekLabel(day, this.screen.today());
  });

  /** `Wednesday 13 May, 18:00 · 1 h`. */
  protected readonly when = computed(() => {
    const block = this.target()?.block;
    if (!block) {
      return '';
    }
    const date = dateLabel(block.day, this.screen.today());
    const day = `${weekdayName(weekdayIndex(block.day))} ${date}`;
    return `${day}, ${block.start ?? block.label ?? ''} · ${durationLabel(block.minutes)}`;
  });

  protected readonly missed = computed(() => {
    const target = this.target();
    return !!target && isMissed(target, this.screen.today());
  });

  /** Null when there is nothing to add to the buttons. */
  protected readonly state = computed(() => {
    const target = this.target();
    if (target?.status === 'DONE') {
      const other = this.all().find(({ block }) => block.id === target.replaces);
      return other === undefined ? 'Done' : `Done, and counts for ${blockName(other)}`;
    }
    if (target?.status === 'REPLACED') {
      const by = this.replacedBy();
      return by === undefined ? 'Replaced' : `Replaced by ${blockName(by)}`;
    }
    if (target?.status === 'NOT_DONE') {
      const reason =
        target.reason === null ? '' : `: ${REASON_LABELS[target.reason].toLowerCase()}`;
      return `Not done${reason}`;
    }
    return this.missed() ? 'Missed' : null;
  });

  /** The moments the app proposes. None for a topic whose blocks lapse. */
  protected readonly free = computed<readonly FreeMoment[]>(() => {
    const target = this.target();
    const weeks = this.weeks();
    if (!target || !weeks || target.topic.whenMissed === 'LAPSE') {
      return [];
    }
    return freeMoments(weeks, target, this.screen.today(), this.screen.minute());
  });

  /** Whether this block needs a new moment, so that the first free one stands on top. */
  protected readonly needsNewMoment = computed(
    () => this.missed() || this.target()?.status === 'NOT_DONE',
  );

  /** Why no moment is offered, in words. */
  protected readonly noOffer = computed(() => {
    if (this.target()?.topic.whenMissed === 'LAPSE') {
      return 'Blocks of this topic lapse, so no moment is offered.';
    }
    if (this.free().length > 0) {
      return null;
    }
    return this.needsNewMoment()
      ? `No free moment is left ${this.week()}, so this block lapses.`
      : `No free moment is left ${this.week()}.`;
  });

  protected readonly days = computed(() => {
    const target = this.target();
    return target
      ? daysLeft(target, this.screen.today()).map((day) => ({
          day,
          label: `${weekdayName(weekdayIndex(day)).slice(0, 3)} ${Number(day.slice(-2))}`,
        }))
      : [];
  });

  /** The day of the block, or today when that is over. */
  private readonly firstDay = computed<IsoDate>(() => {
    const own = this.target()?.block.day;
    const days = this.days().map(({ day }) => day);
    return own !== undefined && days.includes(own) ? own : (days[0] ?? '');
  });

  private readonly firstStart = computed(() => this.target()?.block.start ?? '');

  /**
   * What the two fields hold. They follow a `computed`, which only speaks up when its value changes. So the
   * fetch of every minute does not wipe what the user picked.
   */
  protected readonly day = linkedSignal(() => this.firstDay());
  protected readonly start = linkedSignal(() => this.firstStart());

  /** Why the last try to move was refused, in words. */
  protected readonly refused = linkedSignal<string, string | null>({
    source: () => `${this.day()} ${this.start()}`,
    computation: () => null,
  });

  protected readonly countsAsDone = countsAsDone;

  protected readonly nameOf = blockName;

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected finish(target: BlockNow): void {
    this.closeAnd(() => this.acts.finish(target));
  }

  protected finishFor(target: BlockNow, other: BlockNow): void {
    this.closeAnd(() => this.acts.finishFor(target, other));
  }

  protected swapWith(target: BlockNow, partner: BlockNow): void {
    this.closeAnd(() => this.acts.swap(target, partner));
  }

  protected reopen(target: BlockNow): void {
    this.closeAnd(() => this.acts.reopen(target));
  }

  protected skip(target: BlockNow, reason: NotDoneReason | null): void {
    this.closeAnd(() => this.acts.skip(target, reason));
  }

  protected move(target: BlockNow, to: FreeMoment): void {
    this.closeAnd(() => this.acts.move(target, to));
  }

  /** Moves the block to the day and time in the fields. */
  protected moveToPick(target: BlockNow): void {
    const to = { day: this.day(), start: this.start() };
    const why = whyNotTo(target, to, this.screen.today(), this.screen.minute());
    if (why !== null) {
      this.refused.set(WHY_NOT_WORDS[why]);
      return;
    }
    this.closeAnd(() => this.acts.move(target, to));
  }

  protected close(): void {
    this.sheets.close();
  }

  /** Closing first also means that a second tap has nothing left to hit. */
  private closeAnd(act: () => Promise<void>): void {
    this.close();
    void act();
  }
}
