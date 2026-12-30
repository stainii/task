import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { FocusBlock, FocusWeeks, isDayOff, Minute, Topic, weekOf } from '../../domain/focus';
import { BlockState, HOUR, hourSchedule, TopicRow, WeekBlock, weekRows } from '../../domain/week';
import { LocalStore } from '../../store/local-store';
import { BlockSheets } from '../../ui/block-sheets';
import { focusScreen, topicColour, whyNoWeek } from '../../ui/focus-screen';
import { Glyph } from '../../ui/glyph';
import { durationLabel, weekdayName } from '../../ui/wording';

/** Tall enough for one line of text in a block of a quarter of an hour. */
const PIXELS_PER_HOUR = 56;

const STATE_WORDS: Record<BlockState, string> = {
  DONE: 'Done',
  REPLACED: 'Replaced',
  NOT_DONE: 'Not done',
  MISSED: 'Missed',
  PLANNED: 'Planned',
};

/**
 * This week as a grid of topics by day, with the same week by hour behind a button
 * ([ADR-0014](../../../../docs/adr/0014-two-destinations-and-you-capture-by-typing.md)).
 *
 * Like the Focus screen, it renders from the local store and never from a response.
 */
@Component({
  selector: 'app-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph, RouterLink],
  templateUrl: './week.html',
  styleUrl: './week.css',
})
export class Week {
  private readonly store = inject(LocalStore);
  private readonly sheets = inject(BlockSheets);

  /** Undefined until the store has answered, so the screen does not claim that nothing is planned. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);

  private readonly today = focusScreen(async () => {
    this.weeks.set(await this.store.focusWeeks());
  }).today;

  private readonly days = computed(() => weekOf(this.today()));

  /** Why there is no week on screen, in words. */
  protected readonly nothing = computed(() => whyNoWeek(this.weeks(), this.today()));

  /** The weeks, once there is something to show. */
  private readonly shown = computed(() => {
    const weeks = this.weeks();
    return weeks && this.nothing() === null ? weeks : null;
  });

  protected readonly dayNames = computed(() => {
    const weeks = this.weeks();
    return this.days().map((day, index) => ({
      day,
      name: weekdayName(index).slice(0, 3),
      date: Number(day.slice(-2)),
      today: day === this.today(),
      off: !!weeks && isDayOff(weeks, day),
    }));
  });

  protected readonly rows = computed(() => {
    const weeks = this.shown();
    return weeks ? weekRows(weeks, this.days(), this.today()) : [];
  });

  protected readonly title = computed(() => {
    const done = this.rows().reduce((sum, row) => sum + row.done, 0);
    const planned = this.rows().reduce((sum, row) => sum + row.planned, 0);
    return planned === 0 ? 'No focus blocks this week' : `${done} of ${planned} blocks done`;
  });

  protected readonly scheduleOpen = signal(false);

  /** Null while it is closed. */
  protected readonly schedule = computed(() => {
    const weeks = this.shown();
    return weeks && this.scheduleOpen() ? hourSchedule(weeks, this.days(), this.today()) : null;
  });

  /** The lines of the schedule. The last hour is where it ends, so it has no line of its own. */
  protected readonly hours = computed(() => {
    const schedule = this.schedule();
    if (schedule === null) {
      return [];
    }
    const count = (schedule.to - schedule.from) / HOUR;
    return Array.from({ length: count }, (_, index) => schedule.from / HOUR + index);
  });

  protected toggleSchedule(): void {
    this.scheduleOpen.update((open) => !open);
  }

  protected open({ block }: WeekBlock): void {
    this.sheets.open(block.id);
  }

  protected count(row: TopicRow): string {
    const planned = row.planned === 0 ? [] : [`${row.done} of ${row.planned}`];
    const state = row.topic.removed ? ['removed'] : row.topic.active ? [] : ['paused'];
    const words = [...planned, ...state];
    return words.join(', ') || 'no blocks';
  }

  protected timeOrLabel(block: FocusBlock): string {
    return block.start ?? block.label ?? '';
  }

  /** What a screen reader says for a block: `Done, 18:00`. */
  protected spoken({ block, state }: WeekBlock): string {
    return `${STATE_WORDS[state]}, ${this.timeOrLabel(block)}`;
  }

  protected duration(minutes: number): string {
    return durationLabel(minutes);
  }

  protected colour(topic: Topic): string {
    return topicColour(topic, this.weeks()?.topics ?? []);
  }

  protected readonly hourHeight = `${PIXELS_PER_HOUR}px`;

  /** How far below the top of the schedule this hour is. */
  protected hourTop(hour: number, from: Minute): number {
    return this.pixels(hour * HOUR - from);
  }

  protected pixels(minutes: Minute): number {
    return (minutes / HOUR) * PIXELS_PER_HOUR;
  }
}
