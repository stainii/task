import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { blocksNow, DayOff, FocusBlock } from './focus';
import { FocusChange } from './focus-changes';
import { aBlock, aTopic, someWeeks } from './focus.mother';

/** Runs `/focus-fixtures/days-off/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures', 'days-off');

interface Fixture {
  readonly rule: string;
  readonly blocks: readonly Pick<FocusBlock, 'id' | 'definitionId' | 'topicId' | 'day' | 'start'>[];
  readonly daysOff: readonly DayOff[];
  readonly changes: readonly FocusChange[];
  readonly hidden: readonly string[];
}

describe('the shared fixtures for days off', () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));

  it('has fixtures to run', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as Fixture;

    it(`${file}: ${fixture.rule}`, () => {
      const topics = fixture.blocks.map(({ topicId }) => aTopic({ id: topicId }));
      const blocks = fixture.blocks.map((planned) => aBlock(topics[0], planned));
      const { changes, daysOff, hidden } = fixture;

      for (const arrived of [changes, [...changes].reverse()]) {
        const now = blocksNow(someWeeks({ topics, blocks, daysOff, changes: arrived }));

        expect(now.filter((one) => one.hidden).map(({ block }) => block.id)).toEqual(hidden);
      }
    });
  }
});
