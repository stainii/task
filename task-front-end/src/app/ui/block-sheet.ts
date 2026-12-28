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
import { BlockNow, blocksNow, FocusWeeks, isMissed, weekdayIndex } from '../domain/focus';
import { NotDoneReason } from '../domain/focus-changes';
import { daysLeft, FreeMoment, freeMoments, WhyNot, whyNotTo } from '../domain/free-moments';
import { LocalStore } from '../store/local-store';
import { BlockActs } from './block-acts';
import { BlockSheets } from './block-sheets';
import { focusScreen } from './focus-screen';
import { dateLabel, durationLabel, momentLabel, REASON_LABELS, weekdayName } from './wording';

const WHY_NOT_WORDS: Record<WhyNot, string> = {
  NO_TIME: 'Pick a time first.',
  OVER: 'That moment is over.',
  PAST_MIDNIGHT: 'The block would go past midnight.',
  THERE_ALREADY: 'The block is there already.',
};

const REASONS = Object.entries(REASON_LABELS) as readonly [NotDoneReason, string][];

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
  imports: [A11yModule],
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

  /** Undefined until the store has answered, and null when the block is gone. */
  protected readonly target = computed<BlockNow | null | undefined>(() => {
    const weeks = this.weeks();
    if (weeks === undefined) {
      return undefined;
    }
    const all = weeks === null ? [] : blocksNow(weeks);
    return all.find(({ block }) => block.id === this.blockId()) ?? null;
  });

  protected readonly reasons = REASONS;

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
      return 'Done';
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
      ? 'No free moment is left this week, so this block lapses.'
      : 'No free moment is left this week.';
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

  protected label({ day, start }: FreeMoment): string {
    return momentLabel(day, start);
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected finish(target: BlockNow): void {
    this.closeAnd(() => this.acts.finish(target));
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
