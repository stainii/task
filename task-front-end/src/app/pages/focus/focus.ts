import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { NOW } from '../../clock';
import { addDays, IsoDate, today } from '../../domain/dates';
import { Clearing, firstToClear, tasksAskingForTime } from '../../domain/due-today';
import { blocksToReview, reviewHasStarted } from '../../domain/evening-review';
import {
  BlockEntry,
  BlockNow,
  countsAsDone,
  DayEntry,
  dayLine,
  FocusWeeks,
  isDayOff,
  isMissed,
  Progress,
  progressOf,
  tasksDoneIn,
  tasksOf,
  Topic,
  topicCounts,
  weekdayIndex,
  weekOf,
} from '../../domain/focus';
import { completePatch } from '../../domain/patches';
import { Task } from '../../domain/task';
import { LocalStore } from '../../store/local-store';
import { FocusService } from '../../sync/focus';
import { SyncService } from '../../sync/sync';
import { BlockActs } from '../../ui/block-acts';
import { BlockIdea } from '../../ui/block-idea';
import { BlockSheets } from '../../ui/block-sheets';
import { CompletionToast } from '../../ui/completion-toast';
import { focusScreen, topicColour, whyNoWeek } from '../../ui/focus-screen';
import { Glyph } from '../../ui/glyph';
import { GlyphButton } from '../../ui/glyph-button';
import { RejectedChanges } from '../../ui/rejected-changes';
import { focusChangeRows } from '../../ui/rejections';
import {
  dateLabel,
  dueLabel,
  dueTone,
  durationLabel,
  openBlocksLabel,
  REASON_LABELS,
  SwapOffer,
  swapOffer,
  tasksDoneLabel,
  weekdayName,
  weekLabel,
} from '../../ui/wording';
import { DayButton, DayButtons } from './day-buttons';
import { DueToday } from './due-today';

/** How many tasks a running block shows. It is a place to start, not a second overview. */
const TOP_TASKS = 3;

/** How long the card ignores a tap after it cleared a block. */
const DOUBLE_TAP_MS = 1_000;

/** What a running block shows. */
interface Running extends Progress {
  readonly tasks: readonly Task[];
  readonly more: number;
}

/**
 * Today as a line from morning to evening, with the other days of this week and the next one tap away
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * Like the overview, it renders from the local store and never from a response.
 */
@Component({
  selector: 'app-focus',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BlockIdea, DayButtons, DueToday, Glyph, GlyphButton, RejectedChanges, RouterLink],
  templateUrl: './focus.html',
  styleUrl: './focus.css',
})
export class Focus {
  private readonly store = inject(LocalStore);
  private readonly sync = inject(SyncService);
  private readonly focus = inject(FocusService);
  private readonly acts = inject(BlockActs);
  private readonly sheets = inject(BlockSheets);
  private readonly completionToast = inject(CompletionToast);
  private readonly now = inject(NOW);

  /** Undefined until the store has answered, so the screen does not claim that nothing is planned. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);
  private readonly tasks = signal<readonly Task[]>([]);
  private clearedAt = 0;
  private readonly dueTodayHiddenOn = signal<IsoDate | null>(null);

  private readonly screen = focusScreen(async () => {
    const [weeks, tasks, hiddenOn] = await Promise.all([
      this.store.focusWeeks(),
      this.store.tasks(),
      this.store.dueTodayHiddenOn(),
    ]);
    this.weeks.set(weeks);
    this.tasks.set(tasks);
    this.dueTodayHiddenOn.set(hiddenOn);
  });
  private readonly today = this.screen.today;
  private readonly minute = this.screen.minute;

  /** Null follows today, so a screen left open moves on at midnight. */
  private readonly picked = signal<IsoDate | null>(null);

  /** This week and the next. */
  private readonly days = computed(() => [
    ...weekOf(this.today()),
    ...weekOf(addDays(this.today(), 7)),
  ]);

  private readonly day = computed(() => {
    const picked = this.picked();
    return picked !== null && this.days().includes(picked) ? picked : this.today();
  });

  protected readonly dayButtons = computed<readonly DayButton[]>(() =>
    this.days().map((day) => ({
      day,
      name: weekdayName(weekdayIndex(day)).slice(0, 3),
      date: Number(day.slice(-2)),
      today: day === this.today(),
      picked: day === this.day(),
      off: this.isOff(day),
    })),
  );

  protected readonly title = computed(
    () => `${weekdayName(weekdayIndex(this.day()))} ${dateLabel(this.day(), this.today())}`,
  );

  protected readonly entries = computed<readonly DayEntry[]>(() => {
    const weeks = this.weeks();
    return weeks ? dayLine(weeks, this.day()) : [];
  });

  /** `this week` or `next week`: the one that the counts are about. */
  protected readonly week = computed(() => weekLabel(this.day(), this.today()));

  /** The blocks done in the week of the day on screen, per topic. */
  protected readonly counts = computed(() => {
    const weeks = this.weeks();
    return weeks ? topicCounts(weeks, weekOf(this.day())) : [];
  });

  /** What the banner about open blocks says from 21:00, also while another day is shown. Null without them. */
  protected readonly toReview = computed(() => {
    const weeks = this.weeks();
    const count =
      weeks && reviewHasStarted(this.minute()) ? blocksToReview(weeks, this.today()).length : 0;
    return count === 0 ? null : openBlocksLabel(count);
  });

  /** The card about tasks that are due today, also while another day is shown. Null when there is no reason for it. */
  protected readonly dueToday = computed(() => {
    const weeks = this.weeks();
    const day = this.today();
    if (!weeks || whyNoWeek(weeks, day) !== null || this.dueTodayHiddenOn() === day) {
      return null;
    }
    const tasks = tasksAskingForTime(weeks, this.tasks(), day, this.minute());
    return tasks.length === 0 ? null : { tasks, clearing: firstToClear(weeks, day, this.minute()) };
  });

  /** Shown here as well as on the overview: this is where the block turns out to be open again. */
  protected readonly refused = computed(() =>
    focusChangeRows(this.sync.refusedFocusChanges(), this.now()),
  );

  /** Whether this device knows the blocks of this day. If not, there is nothing to turn off. */
  protected readonly known = computed(
    () => this.weeks() !== undefined && whyNoWeek(this.weeks(), this.day()) === null,
  );

  protected readonly off = computed(() => this.isOff(this.day()));
  protected readonly writable = this.focus.writable;
  protected readonly turning = signal(false);

  /** Whether the last try to turn this day off or on failed. */
  protected readonly notTurned = signal(false);

  /** The entry the now line stands before. Null on another day than today, and on a day off without entries. */
  protected readonly nowIndex = computed(() => {
    if (this.day() !== this.today() || (this.off() && this.entries().length === 0)) {
      return null;
    }
    const next = this.entries().findIndex((entry) => entry.at > this.minute());
    return next === -1 ? this.entries().length : next;
  });

  protected readonly clock = computed(() => {
    const minute = this.minute();
    return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
  });

  /** Why there are no blocks on screen, in words. Null when there are, or when it is not known yet. */
  protected readonly nothing = computed(() => {
    const why = whyNoWeek(this.weeks(), this.day());
    if (why !== null || this.weeks() === undefined) {
      return why;
    }
    return this.off() || this.entries().some((entry) => entry.kind === 'block')
      ? null
      : 'No focus blocks this day.';
  });

  protected pick(day: IsoDate): void {
    this.picked.set(day === this.today() ? null : day);
    this.notTurned.set(false);
  }

  /** Turns the day on screen off, or on again. There is no undo, because the same button is the undo. */
  protected async turn(): Promise<void> {
    const day = this.day();
    this.turning.set(true);
    this.notTurned.set(false);
    try {
      await (this.off() ? this.focus.turnDayOn(day) : this.focus.turnDayOff(day, this.now()));
      await this.screen.reload();
    } catch {
      this.notTurned.set(day === this.day());
    } finally {
      this.turning.set(false);
    }
  }

  /** What the open card shows, or null when this entry is not running now. A closed block is over. */
  protected running(entry: BlockEntry): Running | null {
    if (entry.status !== 'OPEN' || this.day() !== this.today()) {
      return null;
    }
    const progress = progressOf(entry.block, this.minute());
    if (progress === null) {
      return null;
    }
    const tasks = tasksOf(entry.topic, this.topics(), this.tasks(), this.today());
    return {
      ...progress,
      tasks: tasks.slice(0, TOP_TASKS),
      more: Math.max(0, tasks.length - TOP_TASKS),
    };
  }

  /** `3 tasks done`, or null. Only today: this device does not keep closed tasks for longer. */
  protected tasksDone({ block, topic }: BlockEntry): string | null {
    if (block.day !== this.today()) {
      return null;
    }
    const count = tasksDoneIn(block, topic, this.topics(), this.tasks());
    return count === 0 ? null : tasksDoneLabel(count);
  }

  /** What happened to a block besides being done, in words. */
  protected notes(entry: BlockEntry): readonly string[] {
    return [
      ...(entry.moved ? ['moved'] : []),
      ...(entry.swappedWith === null ? [] : ['swapped']),
      ...(isMissed(entry, this.today()) ? ['missed'] : []),
      ...(entry.reason === null ? [] : [REASON_LABELS[entry.reason].toLowerCase()]),
    ];
  }

  /** A block without a time never runs, so it shows its idea all day. */
  protected showsIdea(entry: BlockEntry): boolean {
    const allDay = entry.block.start === null && this.day() === this.today();
    return entry.status === 'OPEN' && (allDay || this.running(entry) !== null);
  }

  /**
   * A swap with the other block of its pair, when that one was missed or not done and this one is still to come. So
   * the card asks which of the two to do. In every other case only the sheet offers a swap.
   */
  protected pickOffer(entry: BlockEntry): SwapOffer | null {
    const weeks = this.weeks();
    const offer = weeks ? swapOffer(weeks, entry, this.today()) : null;
    return offer?.partnerUndone ? offer : null;
  }

  protected swap(entry: BlockEntry, partner: BlockNow): Promise<void> {
    return this.screen.once(entry.block.id, () => this.acts.swap(entry, partner));
  }

  protected readonly countsAsDone = countsAsDone;

  protected open({ block }: BlockEntry): void {
    this.sheets.open(block.id);
  }

  protected finish(entry: BlockEntry): Promise<void> {
    return this.screen.once(entry.block.id, () => this.acts.finish(entry));
  }

  /** The next offer comes in the same place, so the second half of a double tap must not take it. */
  protected async clear(clearing: Clearing): Promise<void> {
    const now = this.now().getTime();
    if (Math.abs(now - this.clearedAt) < DOUBLE_TAP_MS) {
      return;
    }
    this.clearedAt = now;
    return this.screen.once(clearing.target.block.id, () => this.acts.clear(clearing));
  }

  protected hideDueToday(): Promise<void> {
    return this.screen.once('due-today', () => this.store.setDueTodayHiddenOn(this.today()));
  }

  /** Completes a task today, and leaves its block open. */
  protected complete(task: Task): Promise<void> {
    return this.screen.once(task.id, async () => {
      const now = this.now();
      const completion = completePatch(task, now);
      await this.sync.record(completion);
      this.completionToast.offer(task, completion, today(now));
    });
  }

  protected retry(id: string): Promise<void> {
    return this.sync.sendAgain(id);
  }

  protected discard(id: string): Promise<void> {
    return this.sync.forget(id);
  }

  protected colour(topic: Topic): string {
    return topicColour(topic, this.topics());
  }

  protected duration(minutes: number): string {
    return durationLabel(minutes);
  }

  protected due(task: Task): string {
    return dueLabel(task.dueDate, this.today());
  }

  protected tone(task: Task): string {
    return dueTone(task.dueDate, this.today());
  }

  private isOff(day: IsoDate): boolean {
    const weeks = this.weeks();
    return !!weeks && isDayOff(weeks, day);
  }

  private topics(): readonly Topic[] {
    return this.weeks()?.topics ?? [];
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
