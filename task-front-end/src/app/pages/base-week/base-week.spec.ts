import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NOW } from '../../clock';
import { BaseWeek, PlanChange } from '../../domain/base-week';
import { FocusWeeks, NO_LINKS } from '../../domain/focus';
import {
  aBlock,
  aDefinition,
  anAllowedMoment,
  aTopic,
  someFixedHours,
  someWeeks,
} from '../../domain/focus.mother';
import { LocalStore } from '../../store/local-store';
import { AuthService } from '../../sync/auth';
import { FocusApi } from '../../sync/focus-api';
import { SyncApi } from '../../sync/sync-api';
import { SyncService } from '../../sync/sync';
import { SyncStatus } from '../../sync/sync-status';
import { flush, radio } from '../../testing';
import { Overlays } from '../../ui/overlays';
import { BaseWeekPage } from './base-week';

/** The screen over the real store and the real service. Only the HTTP calls are made up. */

@Component({ template: 'the week' })
class WeekStub {}

let harness: RouterTestingHarness;
/** What the server answers to a fetch. */
let served: FocusWeeks;
let previewed: BaseWeek[];
let saved: BaseWeek[];
let previewAnswer: () => Promise<PlanChange[]>;
let saveAnswer: () => Promise<void>;

async function open(weeks: FocusWeeks | null): Promise<void> {
  if (weeks !== null) {
    served = weeks;
    await TestBed.inject(LocalStore).replaceFocusWeeks(weeks);
  }
  harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/week/base', BaseWeekPage);
  await settle();
}

async function settle(): Promise<void> {
  // Not `whenStable`: a navigation that waits for an answer is never stable.
  for (let turn = 0; turn < 10; turn++) {
    await flush();
    harness.fixture.detectChanges();
  }
}

function element(): HTMLElement {
  return harness.fixture.nativeElement as HTMLElement;
}

function words(selector: string): string[] {
  return [...element().querySelectorAll(selector)].map((node) =>
    (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
  );
}

function button(text: string): HTMLButtonElement | undefined {
  return [...element().querySelectorAll<HTMLButtonElement>('button')].find((candidate) =>
    (candidate.textContent ?? '').replace(/\s+/g, ' ').trim().startsWith(text),
  );
}

async function press(text: string): Promise<void> {
  const found = button(text);
  if (found === undefined) {
    throw new Error(`No button '${text}'. On screen: ${words('button').join(', ')}`);
  }
  found.click();
  await settle();
}

/** The last field with this label, because a new row comes last. */
function field(label: string): HTMLInputElement | HTMLSelectElement {
  const found = [...element().querySelectorAll('label')]
    .filter((candidate) => candidate.querySelector('span')?.textContent?.trim().startsWith(label))
    .at(-1)
    ?.querySelector<HTMLInputElement | HTMLSelectElement>('input, select');
  if (!found) {
    throw new Error(`No field '${label}'. On screen: ${words('label > span').join(', ')}`);
  }
  return found;
}

async function fill(label: string, value: string): Promise<void> {
  const control = field(label);
  control.value = value;
  control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input'));
  await settle();
}

async function save(): Promise<BaseWeek> {
  await press('Save…');
  await press('Save the base week');
  const week = saved.at(-1);
  if (week === undefined) {
    throw new Error(`Nothing was saved. Problems: ${words('.problems').join(', ')}`);
  }
  return week;
}

describe('the Base week screen', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    // The interval alone: the fake IndexedDB needs the other timers.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    radio(true);
    served = someWeeks();
    previewed = [];
    saved = [];
    previewAnswer = () => Promise.resolve([]);
    saveAnswer = () => Promise.resolve();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'week', component: WeekStub },
          {
            path: 'week/base',
            component: BaseWeekPage,
            canDeactivate: [(page: BaseWeekPage) => page.canLeave()],
          },
        ]),
        // A Wednesday.
        { provide: NOW, useValue: () => new Date('2026-05-13T12:00:00') },
        { provide: AuthService, useValue: { token: () => Promise.resolve({ kind: 'unknown' }) } },
        { provide: SyncApi, useValue: {} },
        {
          provide: FocusApi,
          useValue: {
            weeks: () => Promise.resolve(served),
            previewBaseWeek: (week: BaseWeek) => {
              previewed.push(week);
              return previewAnswer();
            },
            saveBaseWeek: (week: BaseWeek) => {
              saved.push(week);
              return saveAnswer();
            },
          },
        },
      ],
    });
  });

  afterEach(async () => {
    harness.fixture.destroy();
    await TestBed.inject(SyncService).stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const piano = aTopic({ name: 'Piano', definitions: [aDefinition()] });
  const chores = aTopic({ name: 'Chores', shows: 'REST' });

  it('shows the base week, and offers no save before something changes', async () => {
    await open(
      someWeeks({
        topics: [piano, chores, aTopic({ name: 'Choir', active: false })],
        fixedHours: [someFixedHours()],
        allowedMoments: [
          anAllowedMoment({
            topicId: piano.id,
            maxMinutes: 90,
            costsFreeTime: true,
            duringFixedHours: true,
          }),
        ],
      }),
    );

    expect(words('.summary')).toEqual([
      'Piano 1 block',
      'Chores no blocks · shows all other tasks',
      'Choir no blocks · paused',
      'Wednesday 09:00–17:00 Work',
      'Friday 20:30 only Piano · up to 1 h 30 min · costs free time · during fixed hours',
    ]);
    expect(button('Save…')).toBeUndefined();
  });

  it('adds a topic with blocks, and goes back to the week', async () => {
    await open(someWeeks({ topics: [piano] }));

    await press('Add a topic');
    await fill('Name', 'Running');
    await press('Add a block');
    await fill('Day', 'SUNDAY');
    await fill('Minutes', '40');
    await fill('Time', '09:30');
    await press('Add a block');
    await fill('Moment', 'label');
    await fill('Words', 'Saturday afternoon');
    await fill('Reminder', '13:00');
    const week = await save();

    expect(week.revision).toBe('revision-1');
    expect(week.topics.map(({ name }) => name)).toEqual(['Piano', 'Running']);
    expect(week.topics[1].definitions).toMatchObject([
      { weekday: 'SUNDAY', minutes: 40, start: '09:30', label: null, reminder: null },
      { minutes: 30, start: null, label: 'Saturday afternoon', reminder: '13:00' },
    ]);
    expect(TestBed.inject(Router).url).toBe('/week');
  });

  it('pauses a topic, links it to a context, and changes the other fields', async () => {
    await open(someWeeks({ topics: [piano] }));

    await press('Piano');
    field('Active').click();
    field('Gives way').click();
    await settle();
    await fill('Its blocks show', 'CONTEXT');
    await fill('Context', 'Music');
    await fill('A missed block', 'RESCHEDULE');
    const week = await save();

    expect(week.topics).toEqual([
      {
        ...piano,
        active: false,
        givesWay: true,
        shows: 'CONTEXT',
        context: 'Music',
        whenMissed: 'RESCHEDULE',
      },
    ]);
  });

  it('changes the order of the topics', async () => {
    await open(someWeeks({ topics: [piano, chores] }));

    await press('Chores');
    await press('Move up');

    expect((await save()).topics.map(({ name }) => name)).toEqual(['Chores', 'Piano']);
  });

  it('removes a topic with the moments that were only for it', async () => {
    const forAll = anAllowedMoment();
    await open(
      someWeeks({
        topics: [piano, chores],
        allowedMoments: [anAllowedMoment({ topicId: piano.id }), forAll],
      }),
    );

    await press('Piano');
    await press('Remove topic');
    const week = await save();

    expect(week.topics).toEqual([chores]);
    expect(week.allowedMoments).toEqual([forAll]);
  });

  it('adds the first allowed moment to a week that has none', async () => {
    await open(someWeeks({ topics: [piano] }));
    expect(words('.note').join(' ')).toContain('There are none yet');

    await press('Add a moment');
    await fill('Day', 'THURSDAY');
    await fill('Time', '12:15');
    await fill('For', piano.id);
    await fill('Longest block', '45');
    field('May lie during fixed hours').click();
    await settle();

    expect((await save()).allowedMoments).toMatchObject([
      {
        weekday: 'THURSDAY',
        start: '12:15',
        topicId: piano.id,
        maxMinutes: 45,
        costsFreeTime: false,
        duringFixedHours: true,
      },
    ]);
  });

  it('adds, changes and removes fixed hours', async () => {
    await open(someWeeks({ fixedHours: [someFixedHours({ name: 'Market' })] }));

    await press('Add fixed hours');
    await fill('Name', 'Work');
    await fill('From', '09:00');
    await fill('To', '17:30');
    await press('Wednesday 09:00');
    await press('Remove these hours');

    expect((await save()).fixedHours).toMatchObject([
      { weekday: 'MONDAY', from: '09:00', to: '17:30', name: 'Work' },
    ]);
  });

  it('refuses a second topic that shows the rest, without asking the server', async () => {
    await open(someWeeks({ topics: [piano, chores] }));

    await press('Piano');
    await fill('Its blocks show', 'REST');
    await press('Save…');

    expect(words('.problems p')).toEqual([
      'Only one topic can show all other tasks. Now Piano and Chores do.',
    ]);
    expect(previewed).toEqual([]);
  });

  it('warns about two blocks that overlap, and still saves', async () => {
    await open(someWeeks({ topics: [piano, chores] }));

    await press('Chores');
    await press('Add a block');
    await fill('Day', 'WEDNESDAY');
    await fill('Time', '18:30');

    expect(words('.warning p')[0]).toBe('Wednesday: Piano (18:00) and Chores (18:30) overlap.');
    await press('Save…');
    expect(words('.sheet .warning p')).toEqual([
      'Wednesday: Piano (18:00) and Chores (18:30) overlap.',
    ]);
    await press('Save the base week');
    expect(saved).toHaveLength(1);
  });

  it('says what changes this week and next week before it saves', async () => {
    await open(someWeeks({ topics: [piano] }));
    const gone = aBlock(piano, { day: '2026-05-14' });
    const moved = aBlock(piano, { day: '2026-05-20' });
    const to = { ...moved, day: '2026-05-21', start: '20:00' };
    const added = aBlock(piano, { day: '2026-05-24', start: null, label: 'Sunday morning' });
    previewAnswer = () =>
      Promise.resolve([
        { before: null, after: added },
        { before: moved, after: to },
        { before: gone, after: null },
      ]);

    await press('Piano');
    await fill('Name', 'Keyboard');
    await press('Save…');

    expect(words('.sheet h3')).toEqual(['This week', 'Next week']);
    expect(words('.sheet .changes li')).toEqual([
      'Removed Keyboard Thu 14 May 18:00, 1 h',
      'Changed Keyboard Wed 20 May 18:00, 1 h → Thu 21 May 20:00, 1 h',
      'Added Keyboard Sun 24 May Sunday morning, 1 h',
    ]);
    expect(saved).toEqual([]);

    TestBed.inject(Overlays).escape();
    await settle();
    expect(words('.sheet')).toEqual([]);
    expect(field('Name').value).toBe('Keyboard');
  });

  it('keeps an edit while the screen fetches', async () => {
    await open(someWeeks({ topics: [piano] }));
    await press('Piano');
    await fill('Name', 'Keyboard');

    served = someWeeks({ revision: 'revision-2', topics: [chores] });
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();

    expect((await TestBed.inject(LocalStore).focusWeeks())?.revision).toBe('revision-2');
    expect(field('Name').value).toBe('Keyboard');
    await press('Save…');
    expect(previewed[0].revision).toBe('revision-1');
  });

  it.each([
    [409, 'The base week was changed on another device. Discard your changes to see it.'],
    [400, 'The server refused this base week. Nothing was saved.'],
    [503, 'The server did not answer. Try again in a moment.'],
  ])('keeps the edit when the server answers %i', async (status, problem) => {
    await open(someWeeks({ topics: [piano] }));
    saveAnswer = () => Promise.reject(new HttpErrorResponse({ status }));
    await press('Piano');
    await fill('Name', 'Keyboard');

    await press('Save…');
    await press('Save the base week');

    expect(words('.problems p')).toEqual([problem]);
    expect(field('Name').value).toBe('Keyboard');
    expect(TestBed.inject(Router).url).toBe('/week/base');

    await press('Discard changes');
    expect(field('Name').value).toBe('Piano');
  });

  it('takes no edit while a request runs, because the save would not have it', async () => {
    await open(someWeeks({ topics: [piano] }));
    await press('Piano');
    await fill('Name', 'Keyboard');
    let answerPreview: (changes: PlanChange[]) => void = () => undefined;
    previewAnswer = () => new Promise((resolve) => (answerPreview = resolve));
    saveAnswer = () => new Promise(() => undefined);

    await press('Save…');
    expect(element().querySelector('fieldset')?.disabled).toBe(true);
    expect(button('Add a topic')?.disabled).toBe(true);
    expect(button('Discard changes')?.disabled).toBe(true);

    answerPreview([]);
    await settle();
    expect(element().querySelector('fieldset')?.disabled).toBe(false);

    await press('Save the base week');
    TestBed.inject(Overlays).escape();
    await settle();
    expect(words('.sheet')).toHaveLength(1);
  });

  it('shows what the other device saved after a discard', async () => {
    await open(someWeeks({ topics: [piano] }));
    previewAnswer = () => Promise.reject(new HttpErrorResponse({ status: 409 }));
    served = someWeeks({ revision: 'revision-2', topics: [chores] });
    await press('Piano');
    await fill('Name', 'Keyboard');

    await press('Save…');
    await press('Discard changes');

    expect(words('.topic .title')).toEqual(['Chores']);
  });

  it('can be read without a connection, and not changed', async () => {
    radio(false);
    await open(someWeeks({ topics: [piano] }));

    await press('Piano');

    expect(field('Name').value).toBe('Piano');
    expect(element().querySelector('fieldset')?.disabled).toBe(true);
    expect(button('Add a topic')).toBeUndefined();
    expect(words('[role=status]')[0]).toContain('can only be changed online');
  });

  it('cannot save an edit when the connection went away', async () => {
    await open(someWeeks({ topics: [piano] }));
    await press('Piano');
    await fill('Name', 'Keyboard');

    TestBed.inject(SyncStatus).online.set(false);
    await settle();

    expect(button('Save…')?.disabled).toBe(true);
    expect(field('Name').value).toBe('Keyboard');
  });

  it('adds, changes and removes ideas, and drops the empty ones', async () => {
    await open(someWeeks({ topics: [{ ...piano, ideas: ['Scales', 'Old song'] }] }));
    await press('Piano');
    const type = async (label: string, words: string) => {
      const input = element().querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
      input.value = words;
      input.dispatchEvent(new Event('input'));
      await settle();
    };

    element().querySelector<HTMLButtonElement>('[aria-label="Remove idea 1"]')?.click();
    await settle();
    await type('Idea 1', 'New song ');
    await press('Add an idea');
    await type('Idea 2', 'By ear');
    await press('Add an idea');

    expect((await save()).topics[0].ideas).toEqual(['New song', 'By ear']);
  });

  it('shows the links between blocks, and sends them back as they were', async () => {
    const run = aDefinition({ weekday: 'SUNDAY', start: '10:00' });
    const links = { countsFor: chores.id, standsInFor: [run.id], swapsWith: run.id };
    const practice = aDefinition({ links });
    const running = aTopic({ name: 'Running', definitions: [run] });
    await open(someWeeks({ topics: [{ ...piano, definitions: [practice] }, running, chores] }));
    await press('Piano');
    expect(words('.link')).toEqual([
      'Counts for Chores too',
      'Can stand in for Running, Sunday 10:00',
      'Can swap with Running, Sunday 10:00',
    ]);
    await fill('Name', 'Keyboard');
    expect((await save()).topics[0].definitions[0].links).toEqual(links);
  });

  it('no longer shows a link to a topic that the edit removes', async () => {
    const run = aDefinition();
    const running = aTopic({ name: 'Running', definitions: [run] });
    const practice = aDefinition({ links: { ...NO_LINKS, swapsWith: run.id } });
    await open(someWeeks({ topics: [{ ...piano, definitions: [practice] }, running] }));
    await press('Running');
    await press('Remove topic');
    await press('Piano');

    expect(words('.link')).toEqual([]);
  });

  it('asks before it drops an edit', async () => {
    await open(someWeeks({ topics: [piano] }));
    await press('Piano');
    await fill('Name', 'Keyboard');
    const router = TestBed.inject(Router);

    void router.navigate(['/week']);
    await settle();
    await press('Keep editing');
    expect(router.url).toBe('/week/base');
    expect(field('Name').value).toBe('Keyboard');

    void router.navigate(['/week']);
    await settle();
    await press('Leave');
    expect(router.url).toBe('/week');
  });

  it('says so when this device has no base week yet', async () => {
    radio(false);
    await open(someWeeks({ revision: null }));

    expect(words('.note')).toContain(
      'The base week is not on this device yet. It arrives when the server answers.',
    );
    expect(button('Add a topic')).toBeUndefined();
  });
});
