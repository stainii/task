import { expect, Page, test } from '@playwright/test';

import { capture, openApp, SYNCED, uniqueName } from './app';

/**
 * **The Week screen, the block sheet, the Base week screen, the evening review, the card about tasks due today and a day off fit a phone of 340px, with no cell cut off and nothing to scroll sideways.**
 *
 * This is geometry, so only a real browser can see it. The week comes from this file and not from the
 * server: the example base week has no long names, and no two blocks of one topic on one day. The service
 * worker is off, because its requests would go around `page.route`.
 */
test.use({ viewport: { width: 340, height: 740 }, serviceWorkers: 'block' });

test('the week fits at 340px, with a block sheet or the hour schedule open as well', async ({
  page,
}) => {
  // One week for every fetch, because its blocks have ids of their own.
  const json = aFullWeek();
  await page.route('**/api/focus-weeks', (route) => route.fulfill({ json }));
  await page.goto('/week');
  await expect(page.getByRole('rowheader')).toHaveCount(3, SYNCED);

  await expect(page.locator('nav.tabs a')).toHaveText(['Tasks', 'Focus', 'Week', 'Templates']);
  await expect(page.getByRole('cell').first().getByRole('listitem')).toHaveCount(2);
  expect(await sticksOut(page)).toEqual([]);

  await page.getByRole('cell').first().getByRole('button').first().click();
  await expect(page.getByRole('dialog').getByRole('listitem')).not.toHaveCount(0);
  expect(await sticksOut(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  // A block on Sunday, so its pair is not over on any day of the week.
  await page.getByRole('cell').nth(6).getByRole('button').first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: /counts for Photography/ })).toBeVisible();
  await expect(sheet.getByRole('group', { name: 'Done, in place of' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Swap for this week' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Another idea' })).toBeVisible();
  expect(await sticksOut(page)).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Show the hour schedule' }).click();
  await expect(page.getByRole('region', { name: 'Hour schedule' })).toBeVisible();
  expect(await sticksOut(page)).toEqual([]);
});

test('the base week fits at 340px, with every kind of row open and the preview as well', async ({
  page,
}) => {
  const json = aFullWeek();
  await page.route('**/api/focus-weeks', (route) => route.fulfill({ json }));
  await page.route('**/api/base-week/preview', (route) =>
    route.fulfill({ json: [{ before: json.blocks[0], after: json.blocks[2] }] }),
  );
  await page.goto('/week/base');
  await expect(page.getByRole('button', { name: /Photography/ })).toBeVisible(SYNCED);
  expect(await sticksOut(page)).toEqual([]);

  for (const row of [/^Photography/, /^Monday 09:00/, /^Monday 23:00/]) {
    await page.getByRole('button', { name: row }).click();
    await expect(page.getByRole('group')).toBeVisible();
    expect(await sticksOut(page)).toEqual([]);
  }

  await page.getByRole('checkbox', { name: /^Costs free time/ }).click();
  await page.getByRole('button', { name: 'Save…' }).click();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(1);
  expect(await sticksOut(page)).toEqual([]);
});

test('the evening review fits at 340px, and so does the banner that opens it', async ({ page }) => {
  const json = aFullWeek();
  await page.route('**/api/focus-weeks', (route) => route.fulfill({ json }));
  const evening = new Date();
  evening.setHours(21, 30, 0, 0);
  await page.clock.setFixedTime(evening);
  await page.goto('/focus');
  const banner = page.getByRole('link', { name: /still open/ });
  await expect(banner).toBeVisible(SYNCED);
  expect(await sticksOut(page)).toEqual([]);

  await banner.click();
  // The two of today with only a label are not asked about.
  await expect(page.getByRole('region', { name: /Piano|Photography/ })).toHaveCount(3);
  expect(await sticksOut(page)).toEqual([]);
});

test('the card about tasks due today fits at 340px, with a block to clear', async ({ page }) => {
  const json = aFullWeek();
  const topics = json.topics.map((topic) => ({ ...topic, givesWay: topic.id === 'long' }));
  await page.route('**/api/focus-weeks', (route) => route.fulfill({ json: { ...json, topics } }));
  // The time stands still, and two patches of the same moment have no order. So every act gets its own minute.
  const morningAt = (minute: number) =>
    page.clock.setFixedTime(new Date(new Date().setHours(8, minute, 0, 0)));
  await morningAt(30);

  // The tasks come from the server, so this one is made in the app and completed at the end.
  const task = uniqueName('Photographyequipmentmaintenance and everything around it');
  await openApp(page);
  await capture(page, task);
  await morningAt(31);
  await page.locator('.created').getByRole('button', { name: 'due today' }).click();

  await page.getByRole('link', { name: 'Focus' }).click();
  const card = page.locator('app-due-today');
  await expect(card.getByText(task)).toBeVisible(SYNCED);
  await expect(card.getByRole('button', { name: /^Clear Photography/ })).toBeVisible();
  expect(await sticksOut(page)).toEqual([]);

  await morningAt(32);
  await card.getByRole('button', { name: `Complete: ${task}` }).click();
  await expect(card.getByText(task)).toBeHidden();
});

test('a day off fits at 340px, and a swipe brings next week', async ({ page }) => {
  const json = aFullWeek();
  const today = json.blocks[((new Date().getDay() + 6) % 7) * 4].day;
  const daysOff = [{ day: today, since: new Date().toISOString() }];
  await page.route('**/api/focus-weeks', (route) => route.fulfill({ json: { ...json, daysOff } }));
  await page.goto('/focus');
  await expect(page.getByRole('heading', { name: 'Day off' })).toBeVisible(SYNCED);
  await expect(page.getByRole('button', { name: 'Turn day on' })).toBeEnabled();
  expect(await sticksOut(page)).toEqual([]);

  // Not quite 1, because a snapped row can be a fraction of a pixel off.
  const whole = { ratio: 0.99 };
  const days = page.getByRole('group', { name: /^Days of/ });
  await expect(days.getByRole('button').nth(6)).toBeInViewport(whole);
  await expect(days.getByRole('button').nth(7)).not.toBeInViewport();
  await days.hover();
  await page.mouse.wheel(400, 0);
  await expect(days.getByRole('button').nth(7)).toBeInViewport(whole);
  await expect(days.getByRole('button').nth(13)).toBeInViewport(whole);

  await page.getByRole('link', { name: 'Week' }).click();
  await expect(page.getByRole('columnheader', { name: /day off$/ })).toBeVisible();
  await page.getByRole('button', { name: 'Show the hour schedule' }).click();
  await expect(page.getByRole('region', { name: 'Hour schedule' })).toBeVisible();
  expect(await sticksOut(page)).toEqual([]);
});

/**
 * What is wider than its box or than the screen. A name in the schedule may be cut off, and the days on Focus scroll
 * sideways on purpose.
 */
function sticksOut(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wide = [
      ...document.querySelectorAll<HTMLElement>(
        'html, nav.tabs, app-week *, app-block-sheet *, app-base-week *, app-focus *, app-review *',
      ),
    ]
      .filter((element) => element.closest('.visually-hidden, .days[role=group]') === null)
      .filter((element) => {
        // A long text in a field scrolls inside that field.
        const cutOff = element.matches('input') || getComputedStyle(element).overflowX === 'hidden';
        return (
          element.getBoundingClientRect().right > window.innerWidth ||
          (!cutOff && element.scrollWidth > element.clientWidth && element.clientWidth > 0)
        );
      });
    return wide.map((element) => `${element.className} ${element.textContent?.trim() ?? ''}`);
  });
}

const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

function aFullWeek() {
  const today = new Date();
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ((today.getDay() + 6) % 7),
  );
  const day = (offset: number) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  const links = { countsFor: 'long', standsInFor: ['long 0 null'], swapsWith: 'long 0 20:15' };
  const aDefinition = (id: string, start: string | null, label: string | null) => ({
    id,
    weekday: 'WEDNESDAY',
    minutes: 45,
    start,
    label,
    reminder: null,
    links,
  });
  const topic = (id: string, name: string, active = true) => ({
    id,
    name,
    active,
    whenMissed: 'RESCHEDULE',
    shows: 'NONE',
    context: null,
    givesWay: false,
    ideas: ['Photographyequipmentmaintenance, and everything around it', 'Something short'],
    removed: false,
    definitions: [
      // The id of a block of Sunday, because the links name it.
      aDefinition(`${id} 6 07:15`, '20:15', null),
      aDefinition(`${id} 0 null`, null, 'Wednesday afternoon, after the supermarket'),
    ],
  });
  const block = (topicId: string, offset: number, start: string | null, label: string | null) => ({
    id: crypto.randomUUID(),
    definitionId: `${topicId} ${offset} ${start}`,
    topicId,
    day: day(offset),
    minutes: 45,
    start,
    label,
    reminder: null,
  });

  const week = [0, 1, 2, 3, 4, 5, 6];
  return {
    monday: day(0),
    revision: crypto.randomUUID(),
    topics: [
      topic('piano', 'Piano'),
      topic('long', 'Photographyequipmentmaintenance and everything around it'),
      topic('paused', 'Choir', false),
    ],
    fixedHours: ['MONDAY', 'SUNDAY'].map((weekday) => ({
      id: crypto.randomUUID(),
      weekday,
      from: '09:00',
      to: '17:30',
      name: 'Administration',
    })),
    // One a day, so that there are some left on every day but the last evening.
    allowedMoments: WEEKDAYS.map((weekday) => ({
      id: crypto.randomUUID(),
      weekday,
      start: '23:00',
      topicId: null,
      maxMinutes: null,
      costsFreeTime: true,
      duringFixedHours: false,
    })),
    blocks: week.flatMap((offset) => [
      block('piano', offset, '07:15', null),
      block('piano', offset, '20:00', null),
      block('long', offset, null, 'Wednesday afternoon, after the supermarket'),
      block('long', offset, '20:15', null),
    ]),
    daysOff: [] as { day: string; since: string }[],
    changes: [],
  };
}
