import { bucketOf } from '../domain/buckets';
import { daysUntil, dueIn, IsoDate, today } from '../domain/dates';
import {
  BlockNow,
  FocusBlock,
  FocusWeeks,
  isMissed,
  weekdayIndex,
  WEEKDAYS,
  weekOf,
} from '../domain/focus';
import { swapPartnerOf } from '../domain/block-links';
import { Clearing } from '../domain/due-today';
import { NotDoneReason, PickedReason } from '../domain/focus-changes';
import { FreeMoment } from '../domain/free-moments';
import { Importance, Task } from '../domain/task';

/**
 * How a date is said on screen.
 *
 * **Facts are words** (ADR-0019), and no word is deleted to save space: pruning was built, driven
 * and rejected by the author on the grounds that it loses too much interesting information — the
 * leading indicator being a templates row where *792 days ago · 7 Jun '24* collapsed to one date,
 * deleting a distinction the author had themselves added. So this reads `62 days overdue`, not
 * `62d`, and it says `no due date` rather than rendering nothing.
 *
 * The ladder coarsens with distance because precision stops being useful: the difference between 41
 * and 42 days is not a difference you can act on, and *in 6 weeks* is the answer to the question
 * actually being asked.
 */
export function dueLabel(dueDate: IsoDate | null, today: IsoDate): string {
  const days = dueIn(dueDate, today);
  if (days === null) {
    return 'no due date';
  }

  if (days < 0) {
    return plural(-days, 'day') + ' overdue';
  }
  if (days === 0) {
    return 'today';
  }
  if (days === 1) {
    return 'tomorrow';
  }
  if (days < 14) {
    return `in ${plural(days, 'day')}`;
  }
  if (days < 60) {
    return `in ${plural(Math.round(days / 7), 'week')}`;
  }
  return `in ${plural(Math.round(days / 30), 'month')}`;
}

/** Which of the three states a due date is in, for the colour that backs the words up. */
export function dueTone(dueDate: IsoDate | null, today: IsoDate): 'overdue' | 'today' | 'later' {
  const days = dueIn(dueDate, today);
  if (days === null) {
    return 'later';
  }
  return days < 0 ? 'overdue' : days === 0 ? 'today' : 'later';
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * **What is behind a folded band's door**, in words (ADR-0015).
 *
 * Four variants were built and driven — count only, count + colour stripes, count + words, and both
 * — and words won. Stripes describe a *distribution* nobody can act on ("two of the nine are
 * orange"). At the time they would also have collided with the six-segment bar on the context cards
 * one band above; #82 has since dropped that bar, but the distribution argument stands on its own.
 * What the words answer are the only two questions that would make you open it: **is anything urgent
 * in there**, and **when does the next one arrive**.
 *
 * Urgent means the `focus` bucket — important *and* near — rather than merely overdue: `long-game`
 * is important and far off, which is exactly the thing not to open a band for.
 *
 * **This is for `Also…` alone.** `Starting in the future…` is count-only, because a task that has
 * not started is not taken into consideration by anything that speaks about urgency and that band
 * holds nothing else; asking this function for words about it would produce `soonest 62 days
 * overdue`, which is true, unreadable, and no answer at all to *should I open this*. The caller
 * makes that choice — see `Overview`.
 */
export function foldSummary(tasks: readonly Task[], today: IsoDate): string | null {
  if (tasks.length === 0) {
    return null;
  }

  const urgent = tasks.filter((task) => bucketOf(task, today) === 'focus').length;
  // Not {@link plural}: that pluralises a *noun* by adding an `s`, and a verb agrees the other way
  // round — `1 needs attention`, `2 need attention`.
  const head =
    urgent === 0 ? 'nothing urgent' : `${urgent} ${urgent === 1 ? 'needs' : 'need'} attention`;

  // Undated work never *arrives*, so a band holding nothing else has no second half to say. Half a
  // sentence beats inventing a date, which is this file's rule about not deleting words read the
  // other way round: say what is true and stop.
  const soonest = tasks
    .map((task) => task.dueDate)
    .filter((dueDate) => dueDate !== null)
    .sort((a, b) => a.localeCompare(b))[0];
  return soonest === undefined ? head : `${head} · soonest ${dueLabel(soonest, today)}`;
}

/** How long a focus block takes: `45 min`, `1 h`, `1 h 30 min`. */
export function durationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** `Friday 20:30`, for a moment in the week on screen. */
export function momentLabel(day: IsoDate, start: string): string {
  return `${weekdayName(weekdayIndex(day))} ${start}`;
}

/** `Friday 20:30`, or `Friday 20:30, which costs free time`. */
export function freeMomentLabel({ day, start, costsFreeTime }: FreeMoment): string {
  return momentLabel(day, start) + (costsFreeTime ? ', which costs free time' : '');
}

/** `Friday 20:30`, `Saturday afternoon`, or `Wednesday, after the market` when the label does not name its day. */
export function blockMoment({ day, start, label }: FocusBlock): string {
  if (start !== null) {
    return momentLabel(day, start);
  }
  const weekday = weekdayName(weekdayIndex(day));
  const words = label ?? '';
  return words.toLowerCase().includes(weekday.toLowerCase()) ? words : `${weekday}, ${words}`;
}

/** `Piano, Friday 20:30`. */
export function blockName({ topic, block }: BlockNow): string {
  return `${topic.name}, ${blockMoment(block)}`;
}

/** A swap with the other block of a pair, with the words on its button. */
export interface SwapOffer {
  readonly partner: BlockNow;
  readonly label: string;
  /** Whether that block was missed or not done, so you pick which of the two to do. */
  readonly partnerUndone: boolean;
}

/** Null when the block has no other one to swap with. */
export function swapOffer(weeks: FocusWeeks, target: BlockNow, today: IsoDate): SwapOffer | null {
  const partner = swapPartnerOf(weeks, target, today);
  if (partner === null) {
    return null;
  }
  const why = whyLeftUndone(partner, today);
  if (why !== null) {
    const day = weekdayName(weekdayIndex(partner.block.day));
    const label = `Do ${partner.topic.name} instead. It was ${why} on ${day}`;
    return { partner, label, partnerUndone: true };
  }
  const label =
    whyLeftUndone(target, today) === null
      ? `Swap with ${blockName(partner)}`
      : `Do this on ${blockMoment(partner.block)}, instead of ${partner.topic.name}`;
  return { partner, label, partnerUndone: false };
}

function whyLeftUndone(now: BlockNow, today: IsoDate): 'missed' | 'not done' | null {
  return isMissed(now, today) ? 'missed' : now.status === 'NOT_DONE' ? 'not done' : null;
}

/** The reasons to pick from, in the order of their buttons. */
export const PICKED_REASON_LABELS: Record<PickedReason, string> = {
  FAMILY: 'Family',
  SOMETHING_ELSE: 'Something else',
  NOT_IN_THE_MOOD: 'Not in the mood',
};

export const REASON_LABELS: Record<NotDoneReason, string> = {
  ...PICKED_REASON_LABELS,
  TASKS_DUE_TODAY: 'Tasks due today',
};

/** `2 tasks are due today`. */
export function dueTodayLabel(count: number): string {
  return `${plural(count, 'task')} ${count === 1 ? 'is' : 'are'} due today`;
}

/** What clearing a block does to it, said before the tap. */
export function clearingLabel({ target, to }: Clearing): string {
  if (to !== null) {
    return `Moves to ${freeMomentLabel(to)}`;
  }
  return target.topic.whenMissed === 'LAPSE'
    ? 'Becomes not done'
    : 'Becomes not done, because no free moment is left this week';
}

/** `this week` or `next week`, for a day of the two weeks that this device holds. */
export function weekLabel(day: IsoDate, today: IsoDate): string {
  return weekOf(today).includes(day) ? 'this week' : 'next week';
}

/** `Monday` for 0. */
export function weekdayName(index: number): string {
  const name = WEEKDAYS[index];
  return name[0] + name.slice(1).toLowerCase();
}

/** How many tasks were completed during a focus block. */
export function tasksDoneLabel(count: number): string {
  return `${plural(count, 'task')} done`;
}

/** `2 blocks of today are still open`. */
export function openBlocksLabel(count: number): string {
  return `${plural(count, 'block')} of today ${count === 1 ? 'is' : 'are'} still open`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A calendar date, said out loud: `30 Jun`, or `7 Jun '24` once it is a different year.
 *
 * The dialog needs this where the overview does not. On a row only one of the two dates can ever be
 * live — the task is visible, so *ask me from* is by definition already past — but in the dialog
 * both are editable and side by side, which is the narrowing ADR-0019 records against its own floor
 * 1. Naming a bare `30 Jun` on a date two years back would be the same failure as a calendar glyph:
 * it says *a date* without saying **which**.
 *
 * Formatted here rather than through `Intl`, for `dates.ts`'s reason: the input is a `YYYY-MM-DD`
 * with no zone in it, and the round trip through a `Date` is how `2026-03-01` becomes `2026-02-28`.
 */
export function dateLabel(date: IsoDate, today: IsoDate): string {
  const [year, month, day] = date.split('-');
  const said = `${Number(day)} ${MONTHS[Number(month) - 1]}`;
  return year === today.slice(0, 4) ? said : `${said} '${year.slice(2)}`;
}

/**
 * *When was this template last done?* — **as an elapsed count and a calendar date, both**.
 *
 * The two halves answer different questions and neither substitutes for the other, which is the
 * whole of ADR-0014's argument for the templates list existing beside the omnibox: *792 days ago*
 * is arithmetic, and *7 Jun '24* is a memory. A pruning pass that collapsed this row to one date
 * was built, driven and rejected by the author on exactly that — it deleted a distinction they had
 * added themselves, and it is the leading example in this file's own note about not deleting words.
 *
 * The two nearest days are the exception, and it is not pruning: *last 0 days ago · 14 Aug* on the
 * fourteenth is the same fact said twice, and the date has stopped being a memory because it is
 * today.
 */
export function lastDoneLabel(lastCompletedOn: IsoDate | null, today: IsoDate): string {
  if (lastCompletedOn === null) {
    // Said out loud rather than left blank. An empty cell reads as *this row has no data*, where
    // the fact is *this has never been done* — which on the reminding list is the loudest fact there
    // is, and the reason the row sorts to the top.
    return 'never done';
  }

  const days = -daysUntil(today, lastCompletedOn);
  if (days === 0) {
    return 'last done today';
  }
  if (days === 1) {
    return 'last done yesterday';
  }
  return `last ${plural(days, 'day')} ago · ${dateLabel(lastCompletedOn, today)}`;
}

/**
 * *When a task the overview panel just completed got marked done* — issue #83's toast row.
 *
 * The near end mirrors {@link lastDoneLabel}: `today` / `yesterday` / `2 days ago` are the picker's
 * own three words, so the toast reads back exactly what the swipe or the tap recorded. Past that the
 * offset has stopped being something you hold in your head, so it falls to a calendar date.
 */
export function doneOnLabel(on: IsoDate, today: IsoDate): string {
  const days = -daysUntil(today, on);
  if (days === 0) {
    return 'today';
  }
  if (days === 1) {
    return 'yesterday';
  }
  if (days === 2) {
    return '2 days ago';
  }
  return dateLabel(on, today);
}

/**
 * The four importance grades, in words a person would say.
 *
 * Facts are words (ADR-0019), and these are the labels portal used. The enum names are the wire
 * shape and belong on the wire: `I_DO_NOT_REALLY_CARE` in a dropdown is a database talking.
 */
export function importanceLabel(importance: Importance): string {
  return IMPORTANCE_LABELS[importance];
}

const IMPORTANCE_LABELS: Record<Importance, string> = {
  I_DO_NOT_REALLY_CARE: 'I don’t really care',
  NOT_SO_IMPORTANT: 'Not so important',
  IMPORTANT: 'Important',
  VERY_IMPORTANT: 'Very important',
};

/**
 * **When a sync last actually worked** — ADR-0009's first fact, on `/status`.
 *
 * The clock time while it is still today, because *how long ago* is the question and today's date
 * answers it with something true and useless. From tomorrow the time stops mattering and the day is
 * the whole fact — the same coarsening ladder {@link dueLabel} uses, one rung long.
 *
 * `never` rather than a blank, for {@link lastDoneLabel}'s reason: an empty value reads as a broken
 * line, where the fact is a device that has never reached the server.
 */
export function syncedLabel(at: string | null, now: Date): string {
  if (at === null) {
    return 'never';
  }
  const when = new Date(at);
  const day = today(when);
  if (day === today(now)) {
    return `${pad2(when.getHours())}:${pad2(when.getMinutes())}`;
  }
  return dateLabel(day, today(now));
}

/**
 * **When something was built** — said as a calendar date, and that is the whole argument.
 *
 * ADR-0009 took a date over a commit SHA precisely here: a SHA that has not moved says nothing to a
 * reader, while *12 Jul* on a screen opened in August is self-evidently wrong with no rule, no
 * threshold and nothing to compare against.
 */
export function builtLabel(at: string | null, now: Date): string {
  return at === null ? 'unknown' : dateLabel(today(new Date(at)), today(now));
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}
