import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { IsoDate } from './dates';
import { blocksNow } from './focus';
import { aBlock, aTopic, someWeeks } from './focus.mother';
import { daysLeft, whyNotTo } from './free-moments';

/** Runs `/focus-fixtures/moves/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures', 'moves');

interface Fixture {
  readonly rule: string;
  readonly block: { readonly day: IsoDate; readonly minutes: number };
  readonly to: { readonly day: IsoDate; readonly start: string };
  readonly allowed: boolean;
}

/** Before every day in the fixtures, so that no move is refused because its moment has passed. */
const LONG_AGO = '2026-01-01';

describe('the shared fixtures for a move', () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));

  it('has fixtures to run', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const { rule, block, to, allowed } = JSON.parse(
      readFileSync(join(FIXTURES, file), 'utf8'),
    ) as Fixture;

    it(`${file}: ${rule}`, () => {
      const topic = aTopic();
      const weeks = someWeeks({ topics: [topic], blocks: [aBlock(topic, block)] });
      const [moving] = blocksNow(weeks);

      const mayMove =
        daysLeft(moving, LONG_AGO).includes(to.day) && whyNotTo(moving, to, LONG_AGO, 0) === null;

      expect(mayMove).toBe(allowed);
    });
  }
});
