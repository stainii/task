import { spelledAs } from './context-spelling';
import {
  AllowedMoment,
  BlockDefinition,
  END_OF_DAY,
  FixedHours,
  FocusBlock,
  FocusWeeks,
  Minute,
  minuteOf,
  Topic,
  Weekday,
  WEEKDAYS,
} from './focus';

/**
 * The week as you mean it to be, for the screen that edits it
 * ([ADR-0023](../../../../docs/adr/0023-the-week-is-planned-by-the-server-and-changed-by-you.md)).
 *
 * This is the wire shape of `PUT /api/base-week`. A half-filled form fits in it too: a time or a name that is
 * not there yet is `''`, and a number is `NaN`. {@link problemsOf} says what is missing.
 */
export interface BaseWeek {
  /** The base week this one started from. The server refuses an edit of an older one. */
  readonly revision: string;
  /** Highest priority first. A topic that is left out is removed. */
  readonly topics: readonly Topic[];
  readonly fixedHours: readonly FixedHours[];
  readonly allowedMoments: readonly AllowedMoment[];
}

/** What a save does to one block of this week or next week. */
export interface PlanChange {
  /** Null when the block is added. */
  readonly before: FocusBlock | null;
  /** Null when the block is removed. */
  readonly after: FocusBlock | null;
}

/** The base week behind these weeks, or null when they were stored before the server sent it. */
export function baseWeekOf(weeks: FocusWeeks): BaseWeek | null {
  if (weeks.revision === null) {
    return null;
  }
  return {
    revision: weeks.revision,
    topics: weeks.topics
      .filter((topic) => !topic.removed)
      .map((topic) => ({ ...topic, definitions: inOrder(topic.definitions, placeOf) })),
    fixedHours: inOrder(weeks.fixedHours, ({ from }) => from),
    allowedMoments: inOrder(weeks.allowedMoments, ({ start }) => start),
  };
}

function inOrder<T extends { readonly weekday: Weekday }>(
  items: readonly T[],
  timeOf: (item: T) => string,
): readonly T[] {
  return [...items].sort(
    (a, b) =>
      WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) ||
      timeOf(a).localeCompare(timeOf(b)),
  );
}

/** A label comes after every time of its day. */
function placeOf({ start, label }: BlockDefinition): string {
  return start ?? `24:00 ${label ?? ''}`;
}

/** Two blocks of the base week that take the same time. */
export interface Overlap {
  readonly weekday: Weekday;
  readonly first: { readonly topic: string; readonly start: string };
  readonly second: { readonly topic: string; readonly start: string };
}

/** Every pair, in the order of the week. A paused topic gets no blocks, so it is in nobody's way. */
export function overlapsIn(week: BaseWeek): readonly Overlap[] {
  const timed = week.topics
    .filter((topic) => topic.active)
    .flatMap((topic) =>
      topic.definitions.flatMap(({ weekday, start, minutes }) => {
        if (!start || !(minutes > 0)) {
          return [];
        }
        const from = minuteOf(start);
        return [{ weekday, topic: topic.name, start, from, to: from + minutes }];
      }),
    );
  return inOrder(timed, ({ start }) => start).flatMap((first, index, all) =>
    all
      .slice(index + 1)
      .filter((second) => second.weekday === first.weekday && second.from < first.to)
      .map((second) => ({
        weekday: first.weekday,
        first: { topic: first.topic, start: first.start },
        second: { topic: second.topic, start: second.start },
      })),
  );
}

/** Why this base week cannot be saved, in words. The server refuses the same things. */
export function problemsOf(week: BaseWeek): readonly string[] {
  const problems = week.topics.flatMap(problemsOfTopic);

  const names = week.topics.map(({ name }) => name.trim()).filter((name) => name !== '');
  for (const name of new Set(names.filter((name, index) => names.indexOf(name) !== index))) {
    problems.push(`There are two topics with the name ${name}.`);
  }
  const rest = week.topics.filter((topic) => topic.shows === 'REST');
  if (rest.length > 1) {
    const list = rest.map(said).join(' and ');
    problems.push(`Only one topic can show all other tasks. Now ${list} do.`);
  }

  for (const { name, from, to } of week.fixedHours) {
    const what = name.trim() === '' ? 'Fixed hours' : `The fixed hours ${name.trim()}`;
    if (name.trim() === '') {
      problems.push(`${what} need a name.`);
    }
    if (from === '' || to === '') {
      problems.push(`${what} need a start and an end.`);
    } else if (to <= from) {
      problems.push(`${what} must end after they start.`);
    }
  }
  for (const { start, maxMinutes } of week.allowedMoments) {
    if (start === '') {
      problems.push('An allowed moment needs a time.');
    }
    if (maxMinutes !== null && !isLength(maxMinutes)) {
      problems.push('The longest block of an allowed moment must be a whole number of minutes.');
    }
  }
  return [...new Set(problems)];
}

function problemsOfTopic(topic: Topic): string[] {
  const problems: string[] = [];
  if (topic.name.trim() === '') {
    problems.push('Every topic needs a name.');
  }
  if (topic.shows === 'CONTEXT' && (topic.context ?? '').trim() === '') {
    problems.push(`${said(topic)} needs the context whose tasks it shows.`);
  }
  for (const { start, label, minutes } of topic.definitions) {
    if (start === '') {
      problems.push(`A block of ${said(topic)} needs a time.`);
    }
    if (start === null && (label ?? '').trim() === '') {
      problems.push(`A block of ${said(topic)} needs words for its moment.`);
    }
    if (!isLength(minutes)) {
      problems.push(`A block of ${said(topic)} needs a length in minutes.`);
    } else if (start && endsAt(start, minutes) > END_OF_DAY) {
      problems.push(`A block of ${said(topic)} goes past midnight.`);
    }
  }
  return problems;
}

function endsAt(start: string, minutes: number): Minute {
  return minuteOf(start) + minutes;
}

function isLength(minutes: number): boolean {
  return Number.isInteger(minutes) && minutes > 0;
}

function said({ name }: Topic): string {
  return name.trim() === '' ? 'a topic without a name' : name.trim();
}

/** What a block may do for others, in words. A link to something that this edit removes goes with it. */
export function linksInWords(week: BaseWeek, { links }: BlockDefinition): readonly string[] {
  const blocks = week.topics.flatMap((topic) =>
    topic.definitions.map(({ id, weekday, start, label }) => ({
      id,
      said: `${topic.name}, ${start === null ? label : `${dayOf(weekday)} ${start}`}`,
    })),
  );
  const saidOf = (ids: readonly (string | null)[]) =>
    blocks.filter(({ id }) => ids.includes(id)).map(({ said }) => said);
  return [
    ...week.topics
      .filter(({ id }) => id === links.countsFor)
      .map(({ name }) => `Counts for ${name} too`),
    ...saidOf(links.standsInFor).map((said) => `Can stand in for ${said}`),
    ...saidOf([links.swapsWith]).map((said) => `Can swap with ${said}`),
  ];
}

function dayOf(weekday: Weekday): string {
  return weekday[0] + weekday.slice(1).toLowerCase();
}

/** The base week as it is sent: without outer spaces, and with each context as the tasks spell it. */
export function toSend(week: BaseWeek, contexts: readonly string[]): BaseWeek {
  return {
    ...week,
    topics: week.topics.map((topic) => ({
      ...topic,
      name: topic.name.trim(),
      // An idea without words was added and never filled in.
      ideas: topic.ideas.map((idea) => idea.trim()).filter((idea) => idea !== ''),
      context: topic.context === null ? null : spelledAs(contexts, topic.context),
      definitions: topic.definitions.map((definition) => ({
        ...definition,
        label: definition.label?.trim() ?? null,
      })),
    })),
    fixedHours: week.fixedHours.map((hours) => ({ ...hours, name: hours.name.trim() })),
  };
}
