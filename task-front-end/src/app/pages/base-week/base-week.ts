import { A11yModule } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import {
  BaseWeek,
  baseWeekOf,
  linksInWords,
  Overlap,
  overlapsIn,
  PlanChange,
  problemsOf,
  toSend,
} from '../../domain/base-week';
import {
  AllowedMoment,
  BlockDefinition,
  FixedHours,
  FocusBlock,
  FocusWeeks,
  NO_LINKS,
  Topic,
  Weekday,
  weekdayIndex,
  WEEKDAYS,
  weekOf,
} from '../../domain/focus';
import { LocalStore } from '../../store/local-store';
import { FocusService } from '../../sync/focus';
import { focusScreen, topicColour } from '../../ui/focus-screen';
import { Overlays } from '../../ui/overlays';
import { dateLabel, durationLabel, weekdayName } from '../../ui/wording';

const SHOWS_WORDS: Record<Topic['shows'], string> = {
  NONE: 'No tasks',
  CONTEXT: 'The tasks of one context',
  REST: 'All other tasks',
};

/** What a new block starts with. */
const DEFAULT_MINUTES = 30;

/** What the save does to one block, in words. */
interface ChangeLine {
  readonly kind: 'Added' | 'Removed' | 'Changed';
  readonly topic: string;
  readonly moment: string;
}

/** What the user is asked before the base week is saved. */
interface Preview {
  /** What the save sends. */
  readonly week: BaseWeek;
  readonly weeks: readonly { readonly title: string; readonly lines: readonly ChangeLine[] }[];
}

/**
 * The base week: topics with their blocks, fixed hours, and the moments a block may move to
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * It is one form with one save, because the save is what replans this week and next week. The server says
 * first what that changes.
 */
@Component({
  selector: 'app-base-week',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, RouterLink],
  templateUrl: './base-week.html',
  styleUrl: './base-week.css',
})
export class BaseWeekPage {
  private readonly store = inject(LocalStore);
  private readonly focus = inject(FocusService);
  private readonly router = inject(Router);
  private readonly overlays = inject(Overlays);

  protected readonly WEEKDAYS = WEEKDAYS;
  protected readonly SHOWS = Object.entries(SHOWS_WORDS) as [Topic['shows'], string][];

  /** Undefined until the store has answered. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);
  protected readonly contexts = signal<readonly string[]>([]);

  private readonly today = focusScreen(async () => {
    const [weeks, contexts] = await Promise.all([this.store.focusWeeks(), this.store.contexts()]);
    this.contexts.set(contexts);
    this.weeks.set(weeks);
  }).today;

  private readonly held = computed(() => {
    const weeks = this.weeks();
    return weeks ? baseWeekOf(weeks) : null;
  });

  /**
   * What the user made of it, or null when they changed nothing. The screen fetches every minute, and that
   * must not wipe an edit. So the edit stands apart from what the server sent.
   */
  private readonly edited = signal<BaseWeek | null>(null);

  protected readonly week = computed(() => this.edited() ?? this.held());
  protected readonly dirty = computed(() => this.edited() !== null);
  protected readonly missing = computed(() => this.weeks() !== undefined && this.week() === null);
  protected readonly writable = this.focus.writable;

  /** The id of the one row whose fields are open. */
  protected readonly opened = signal<string | null>(null);

  protected readonly overlaps = computed(() => {
    const week = this.week();
    return week ? overlapsIn(week).map(overlapLabel) : [];
  });

  /** Why the last try to save did not work, in words. They stand until the next edit or try. */
  protected readonly problems = signal<readonly string[]>([]);
  protected readonly busy = signal(false);

  /** Not while a request runs: the save sends what was there when it started, and an edit would get lost. */
  protected readonly editable = computed(() => this.writable() && !this.busy());

  protected readonly preview = signal<Preview | null>(null);

  /** Set while the user is asked whether to drop the edit. */
  protected readonly leaving = signal<((leave: boolean) => void) | null>(null);

  constructor() {
    effect((onCleanup) => {
      if (this.preview() !== null) {
        onCleanup(this.overlays.open(() => this.closePreview()));
      }
    });
    effect((onCleanup) => {
      const answer = this.leaving();
      if (answer !== null) {
        onCleanup(this.overlays.open(() => answer(false)));
      }
    });
  }

  /** The route guard's question. A stray tap on a tab must not drop an edit. */
  canLeave(): boolean | Promise<boolean> {
    if (!this.dirty()) {
      return true;
    }
    this.leaving()?.(false);
    this.preview.set(null);
    return new Promise((resolve) => {
      this.leaving.set((leave) => {
        this.leaving.set(null);
        resolve(leave);
      });
    });
  }

  protected toggle(id: string): void {
    this.opened.update((opened) => (opened === id ? null : id));
  }

  protected addTopic(): void {
    const topic: Topic = {
      id: crypto.randomUUID(),
      name: '',
      active: true,
      removed: false,
      whenMissed: 'RESCHEDULE',
      shows: 'NONE',
      context: null,
      givesWay: false,
      ideas: [],
      definitions: [],
    };
    this.edit((week) => ({ ...week, topics: [...week.topics, topic] }));
    this.opened.set(topic.id);
  }

  protected editTopic(id: string, fields: Partial<Topic>): void {
    this.edit((week) => ({ ...week, topics: withEdit(week.topics, id, fields) }));
  }

  protected editShows(id: string, shows: string): void {
    this.editTopic(id, {
      shows: shows as Topic['shows'],
      context: shows === 'CONTEXT' ? '' : null,
    });
  }

  /** Its allowed moments go with it, because they were for this topic only. */
  protected removeTopic(id: string): void {
    this.edit((week) => ({
      ...week,
      topics: without(week.topics, id),
      allowedMoments: week.allowedMoments.filter((moment) => moment.topicId !== id),
    }));
  }

  /** One place up for -1, and one down for 1. */
  protected moveTopic(index: number, by: -1 | 1): void {
    this.edit((week) => {
      const topics = [...week.topics];
      [topics[index], topics[index + by]] = [topics[index + by], topics[index]];
      return { ...week, topics };
    });
  }

  protected addBlock(topic: Topic): void {
    const definition: BlockDefinition = {
      id: crypto.randomUUID(),
      weekday: 'MONDAY',
      minutes: DEFAULT_MINUTES,
      start: '',
      label: null,
      reminder: null,
      links: NO_LINKS,
    };
    this.editTopic(topic.id, { definitions: [...topic.definitions, definition] });
  }

  protected editBlock(topic: Topic, id: string, fields: Partial<BlockDefinition>): void {
    this.editTopic(topic.id, { definitions: withEdit(topic.definitions, id, fields) });
  }

  protected editBlockKind(topic: Topic, id: string, kind: string): void {
    const fields =
      kind === 'time' ? { start: '', label: null, reminder: null } : { start: null, label: '' };
    this.editBlock(topic, id, fields);
  }

  protected removeBlock(topic: Topic, id: string): void {
    this.editTopic(topic.id, { definitions: without(topic.definitions, id) });
  }

  protected linksOf(week: BaseWeek, definition: BlockDefinition): readonly string[] {
    return linksInWords(week, definition);
  }

  protected addIdea(topic: Topic): void {
    this.editTopic(topic.id, { ideas: [...topic.ideas, ''] });
  }

  protected editIdea(topic: Topic, index: number, idea: string): void {
    this.editTopic(topic.id, { ideas: topic.ideas.map((old, at) => (at === index ? idea : old)) });
  }

  protected removeIdea(topic: Topic, index: number): void {
    this.editTopic(topic.id, { ideas: topic.ideas.filter((_, at) => at !== index) });
  }

  protected addFixedHours(): void {
    const id = crypto.randomUUID();
    const hours: FixedHours = { id, weekday: 'MONDAY', from: '', to: '', name: '' };
    this.edit((week) => ({ ...week, fixedHours: [...week.fixedHours, hours] }));
    this.opened.set(id);
  }

  protected editFixedHours(id: string, fields: Partial<FixedHours>): void {
    this.edit((week) => ({ ...week, fixedHours: withEdit(week.fixedHours, id, fields) }));
  }

  protected removeFixedHours(id: string): void {
    this.edit((week) => ({ ...week, fixedHours: without(week.fixedHours, id) }));
  }

  protected addMoment(): void {
    const moment: AllowedMoment = {
      id: crypto.randomUUID(),
      weekday: 'MONDAY',
      start: '',
      topicId: null,
      maxMinutes: null,
      costsFreeTime: false,
      duringFixedHours: false,
    };
    this.edit((week) => ({ ...week, allowedMoments: [...week.allowedMoments, moment] }));
    this.opened.set(moment.id);
  }

  protected editMoment(id: string, fields: Partial<AllowedMoment>): void {
    this.edit((week) => ({ ...week, allowedMoments: withEdit(week.allowedMoments, id, fields) }));
  }

  protected removeMoment(id: string): void {
    this.edit((week) => ({ ...week, allowedMoments: without(week.allowedMoments, id) }));
  }

  private edit(change: (week: BaseWeek) => BaseWeek): void {
    const week = this.week();
    if (week !== null) {
      this.edited.set(change(week));
      this.problems.set([]);
    }
  }

  protected closePreview(): void {
    if (!this.busy()) {
      this.preview.set(null);
    }
  }

  protected discard(): void {
    this.edited.set(null);
    this.problems.set([]);
  }

  /** Asks the server what a save would change, and shows that. */
  protected async review(): Promise<void> {
    const edited = this.edited();
    if (edited === null) {
      return;
    }
    const problems = problemsOf(edited);
    this.problems.set(problems);
    if (problems.length > 0) {
      return;
    }
    const week = toSend(edited, this.contexts());
    await this.trying(async () => {
      const changes = await this.focus.previewBaseWeek(week);
      this.preview.set({ week, weeks: this.byWeek(changes, week.topics) });
    });
  }

  protected async save(week: BaseWeek): Promise<void> {
    await this.trying(async () => {
      await this.focus.saveBaseWeek(week);
      this.edited.set(null);
      this.preview.set(null);
      await this.router.navigate(['/week']);
    });
  }

  private async trying(act: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await act();
    } catch (error) {
      this.preview.set(null);
      this.problems.set([whyNotSaved(error)]);
      if (statusOf(error) === 409) {
        // So that a discard shows what the other device saved.
        await this.focus.refresh();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private byWeek(changes: readonly PlanChange[], topics: readonly Topic[]): Preview['weeks'] {
    const names = new Map(
      [...(this.weeks()?.topics ?? []), ...topics].map((topic) => [topic.id, topic.name]),
    );
    const thisWeek = weekOf(this.today());
    const lines = changes
      .flatMap(({ before, after }) => {
        const block = after ?? before;
        if (block === null) {
          return [];
        }
        const kind = before === null ? 'Added' : after === null ? 'Removed' : 'Changed';
        const moments = [before, after].filter((one) => one !== null).map((one) => this.said(one));
        const topic = names.get(block.topicId) ?? '';
        const day = (before ?? block).day;
        return [{ day, line: { kind, topic, moment: moments.join(' → ') } as ChangeLine }];
      })
      .sort((a, b) => a.day.localeCompare(b.day));
    return [
      { title: 'This week', mine: (day: string) => thisWeek.includes(day) },
      { title: 'Next week', mine: (day: string) => !thisWeek.includes(day) },
    ].map(({ title, mine }) => ({
      title,
      lines: lines.filter(({ day }) => mine(day)).map(({ line }) => line),
    }));
  }

  /** `Tue 12 May 20:00, 45 min`. */
  private said(block: FocusBlock): string {
    const day = `${weekdayName(weekdayIndex(block.day)).slice(0, 3)} ${dateLabel(block.day, this.today())}`;
    return `${day} ${block.start ?? block.label ?? ''}, ${durationLabel(block.minutes)}`;
  }

  protected topicSummary(topic: Topic): string {
    const count = topic.definitions.length;
    const words = [count === 0 ? 'no blocks' : `${count} ${count === 1 ? 'block' : 'blocks'}`];
    if (topic.shows !== 'NONE') {
      words.push(`shows ${topic.shows === 'REST' ? 'all other tasks' : topic.context || '…'}`);
    }
    if (!topic.active) {
      words.push('paused');
    }
    return words.join(' · ');
  }

  protected momentSummary(moment: AllowedMoment): string {
    const topic = this.week()?.topics.find(({ id }) => id === moment.topicId);
    return [
      topic === undefined ? 'every topic' : `only ${topic.name}`,
      ...(moment.maxMinutes ? [`up to ${durationLabel(moment.maxMinutes)}`] : []),
      ...(moment.costsFreeTime ? ['costs free time'] : []),
      ...(moment.duringFixedHours ? ['during fixed hours'] : []),
    ].join(' · ');
  }

  protected colour(topic: Topic): string {
    return topicColour(topic, this.week()?.topics ?? []);
  }

  protected dayName(weekday: Weekday): string {
    return weekdayName(WEEKDAYS.indexOf(weekday));
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected weekdayIn(event: Event): Weekday {
    return this.valueOf(event) as Weekday;
  }

  protected checkedIn(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  /** `NaN` when the field is empty. */
  protected numberIn(event: Event): number {
    return (event.target as HTMLInputElement).valueAsNumber;
  }

  /** Null when the field is empty. */
  protected optionalNumberIn(event: Event): number | null {
    const value = this.numberIn(event);
    return Number.isNaN(value) ? null : value;
  }
}

function withEdit<T extends { readonly id: string }>(
  items: readonly T[],
  id: string,
  fields: Partial<T>,
): readonly T[] {
  return items.map((item) => (item.id === id ? { ...item, ...fields } : item));
}

function without<T extends { readonly id: string }>(items: readonly T[], id: string): readonly T[] {
  return items.filter((item) => item.id !== id);
}

function overlapLabel({ weekday, first, second }: Overlap): string {
  const day = weekdayName(WEEKDAYS.indexOf(weekday));
  const names = [first, second].map(
    ({ topic, start }) => `${topic.trim() || 'a new topic'} (${start})`,
  );
  return `${day}: ${names.join(' and ')} overlap.`;
}

/** 0 when there was no answer. */
function statusOf(error: unknown): number {
  return error instanceof HttpErrorResponse ? error.status : 0;
}

function whyNotSaved(error: unknown): string {
  const status = statusOf(error);
  if (status === 409) {
    return 'The base week was changed on another device. Discard your changes to see it.';
  }
  if (status === 400) {
    return 'The server refused this base week. Nothing was saved.';
  }
  return 'The server did not answer. Try again in a moment.';
}
