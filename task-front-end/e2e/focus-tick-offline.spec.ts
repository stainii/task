import { expect, Locator, Page, Request, test } from '@playwright/test';

import { drained, offline, openWitness, SYNCED } from './app';

/**
 * **A block that is ticked off or moved without a connection changes at once, and reaches the other
 * device later.**
 *
 * Focus changes have a queue of their own and no stream (ADR-0023). So this is the only place where
 * that queue, the real endpoint and the fetch of the other device meet. The rules of the queue, the undo
 * and the refusals are vitest's.
 *
 * The stack is shared and has one base week, so these tests cannot make a block of their own. Each
 * takes the first open block of the week, and undoes its change at the end.
 */
test('a block ticked off offline shows at once, and then on the other device', async ({
  browser,
  page,
  context,
}) => {
  await page.goto('/focus');
  const day = await pickDayWithOpenBlock(page);
  const open = await openBlocks(page).count();
  const done = await doneBlocks(page).count();

  const witness = await openWitness(browser);
  let fetched: Request | null = null;
  witness.on('request', (request) => {
    if (request.url().endsWith('/api/focus-weeks')) {
      fetched = request;
    }
  });
  await witness.goto('/focus');
  await pickDay(witness, day);
  await expect(openBlocks(witness)).toHaveCount(open);

  await context.setOffline(true);
  await offline(page);
  await openBlocks(page).first().click();

  await expect(doneBlocks(page)).toHaveCount(done + 1);
  await expect(openBlocks(page)).toHaveCount(open - 1);
  await expect(page.locator('.indicator')).toBeVisible();
  await expect(doneBlocks(witness)).toHaveCount(done);

  const sending = page.waitForRequest('**/api/focus-changes');
  await context.setOffline(false);
  const sent = await sending;
  try {
    await drained(page);
    await expect(doneBlocks(page)).toHaveCount(done + 1);
    await expect(doneBlocks(witness)).toHaveCount(done + 1, SYNCED);
  } finally {
    await openAgain(witness, fetched ?? sent, sent.postDataJSON() as Change);
  }
});

/**
 * The same road for a move, because its day and time are fields that only a real server can refuse.
 *
 * It moves the first open block to 22:30 on Sunday, where the longest block of the example week still fits.
 * So this test cannot pass on a Sunday after that time.
 */
test('a block moved offline shows on its new day at once, and then on the other device', async ({
  browser,
  page,
  context,
}) => {
  await page.goto('/focus');
  await pickDayWithOpenBlock(page);
  await page
    .locator('.block', { has: openBlocks(page) })
    .first()
    .getByRole('heading')
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();

  const witness = await openWitness(browser);
  let fetched: Request | null = null;
  witness.on('request', (request) => {
    if (request.url().endsWith('/api/focus-weeks')) {
      fetched = request;
    }
  });
  await witness.goto('/focus');
  await pickDay(witness, SUNDAY);
  await expect(movedBlocks(witness)).toHaveCount(0);

  await context.setOffline(true);
  await offline(page);
  const days = sheet.getByRole('combobox', { name: 'Day' });
  await days.selectOption({ index: (await days.locator('option').count()) - 1 });
  await sheet.getByLabel('Time', { exact: true }).fill('22:30');
  await sheet.getByRole('button', { name: 'Move', exact: true }).click();

  await expect(sheet).toBeHidden();
  await pickDay(page, SUNDAY);
  await expect(movedBlocks(page)).toHaveCount(1);
  await expect(movedBlocks(witness)).toHaveCount(0);

  const sending = page.waitForRequest('**/api/focus-changes');
  await context.setOffline(false);
  const sent = await sending;
  try {
    await drained(page);
    await expect(movedBlocks(page)).toHaveCount(1);
    await expect(movedBlocks(witness)).toHaveCount(1, SYNCED);
  } finally {
    await openAgain(witness, fetched ?? sent, sent.postDataJSON() as Change);
  }
});

const SUNDAY = 6;

function movedBlocks(page: Page): Locator {
  return page.locator('.block', { hasText: 'moved' }).filter({ hasText: '22:30' });
}

interface Change {
  readonly id: string;
  readonly blockId: string;
}

function openBlocks(page: Page): Locator {
  return page.getByRole('button', { name: /^Done: / });
}

function doneBlocks(page: Page): Locator {
  return page.locator('.block.done');
}

function dayButtons(page: Page): Locator {
  return page.getByRole('group', { name: 'Days of this week' }).getByRole('button');
}

async function pickDay(page: Page, day: number): Promise<void> {
  await dayButtons(page).nth(day).click();
  await expect(dayButtons(page).nth(day)).toHaveAttribute('aria-pressed', 'true');
}

async function pickDayWithOpenBlock(page: Page): Promise<number> {
  // The counts are there once the week is.
  await expect(page.getByRole('list', { name: 'Blocks done this week' })).toBeVisible(SYNCED);
  for (let day = 0; day < 7; day++) {
    await pickDay(page, day);
    if ((await openBlocks(page).count()) > 0) {
      return day;
    }
  }
  throw new Error('Every block of this week is done, so there is nothing to tick off.');
}

/**
 * Undoes the change through the API. The toast that offers undo is gone by now, and a block that stays
 * done would leave one block fewer for the next run. The token is the one `signedIn` was sent with.
 */
async function openAgain(page: Page, signedIn: Request, change: Change): Promise<void> {
  const response = await page.request.post('/api/focus-changes', {
    headers: { authorization: (await signedIn.headerValue('authorization')) ?? '' },
    data: {
      id: crypto.randomUUID(),
      blockId: change.blockId,
      dateTime: new Date().toISOString(),
      status: null,
      voids: change.id,
    },
  });
  expect(response.ok()).toBe(true);
}
