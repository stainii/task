import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  PendingTasks,
  signal,
} from '@angular/core';

import { NOW } from '../../clock';
import { IsoDate, today } from '../../domain/dates';
import {
  covers,
  DayEntry,
  dayLine,
  FocusWeeks,
  Minute,
  Progress,
  progressOf,
  tasksOf,
  Topic,
  WEEKDAYS,
  weekOf,
} from '../../domain/focus';
import { Task } from '../../domain/task';
import { LocalStore } from '../../store/local-store';
import { FocusService } from '../../sync/focus';
import { SyncService } from '../../sync/sync';
import { dateLabel, dueLabel, dueTone, durationLabel } from '../../ui/wording';

/** How many tasks a running block shows. It is a place to start, not a second overview. */
const TOP_TASKS = 3;

/** Short enough that a block opens within seconds of its start. */
const TICK_MS = 5_000;

const TOPIC_COLOURS = 6;

/** What a running block shows. */
interface Running extends Progress {
  readonly tasks: readonly Task[];
  readonly more: number;
}

/**
 * Today as a line from morning to evening, with the other days of this week one tap away
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * Like the overview, it renders from the local store and never from a response.
 */
@Component({
  selector: 'app-focus',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './focus.html',
  styleUrl: './focus.css',
})
export class Focus {
  private readonly store = inject(LocalStore);
  private readonly sync = inject(SyncService);
  private readonly focus = inject(FocusService);
  private readonly now = inject(NOW);
  private readonly pending = inject(PendingTasks);

  /** Undefined until the store has answered, so the screen does not claim that nothing is planned. */
  private readonly weeks = signal<FocusWeeks | null | undefined>(undefined);
  private readonly tasks = signal<readonly Task[]>([]);

  private readonly today = signal<IsoDate>(today(this.now()));
  private readonly minute = signal<Minute>(minuteNow(this.now()));

  /** Null follows today, so a screen left open moves on at midnight. */
  private readonly picked = signal<IsoDate | null>(null);

  private readonly days = computed(() => weekOf(this.today()));

  private readonly day = computed(() => {
    const picked = this.picked();
    return picked !== null && this.days().includes(picked) ? picked : this.today();
  });

  protected readonly dayButtons = computed(() =>
    this.days().map((day, index) => ({
      day,
      name: weekdayName(index).slice(0, 3),
      date: Number(day.slice(-2)),
      today: day === this.today(),
      picked: day === this.day(),
    })),
  );

  protected readonly title = computed(
    () => `${weekdayName(this.days().indexOf(this.day()))} ${dateLabel(this.day(), this.today())}`,
  );

  protected readonly entries = computed<readonly DayEntry[]>(() => {
    const weeks = this.weeks();
    return weeks ? dayLine(weeks, this.day()) : [];
  });

  /** The entry the now line stands before. Null on another day than today. */
  protected readonly nowIndex = computed(() => {
    if (this.day() !== this.today()) {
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
    const weeks = this.weeks();
    if (weeks === undefined) {
      return null;
    }
    if (weeks === null || !covers(weeks, this.day())) {
      return 'This week is not on this device yet. It arrives when the server answers.';
    }
    if (weeks.topics.length === 0) {
      return 'There is no base week yet.';
    }
    return this.entries().some((entry) => entry.kind === 'block')
      ? null
      : 'No focus blocks this day.';
  });

  constructor() {
    effect(() => {
      this.sync.revision();
      void this.pending.run(() => this.reload());
    });

    void this.focus.refresh();

    const tick = () => this.tick();
    const timer = setInterval(tick, TICK_MS);
    // A hidden page's timers are held back, so a phone that wakes up would show an old minute.
    document.addEventListener('visibilitychange', tick);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    });
  }

  protected pick(day: IsoDate): void {
    this.picked.set(day === this.today() ? null : day);
  }

  /** What the open card shows, or null when this entry is not running now. */
  protected running(entry: DayEntry): Running | null {
    if (entry.kind === 'fixed' || this.day() !== this.today()) {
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

  protected colour(topic: Topic): string {
    const place = this.topics().indexOf(topic) % TOPIC_COLOURS;
    return `var(--app-topic-${place + 1})`;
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

  private topics(): readonly Topic[] {
    return this.weeks()?.topics ?? [];
  }

  private tick(): void {
    this.today.set(today(this.now()));
    this.minute.set(minuteNow(this.now()));
  }

  private async reload(): Promise<void> {
    try {
      const [weeks, tasks] = await Promise.all([this.store.focusWeeks(), this.store.tasks()]);
      this.tick();
      this.weeks.set(weeks);
      this.tasks.set(tasks);
    } catch (error) {
      // Nobody awaits this, and `SyncStatus.storeUnavailable` already says so on screen.
      console.error('The Focus screen could not read the local store.', error);
    }
  }
}

function minuteNow(now: Date): Minute {
  return now.getHours() * 60 + now.getMinutes();
}

function weekdayName(index: number): string {
  const name = WEEKDAYS[index];
  return name[0] + name.slice(1).toLowerCase();
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
