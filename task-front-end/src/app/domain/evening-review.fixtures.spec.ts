import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { IsoDate } from './dates';
import { blocksToReview } from './evening-review';
import { FocusBlock } from './focus';
import { FocusChange } from './focus-changes';
import { aBlock, aTopic, someWeeks } from './focus.mother';

/** Runs `/focus-fixtures/review/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures', 'review');

interface Fixture {
  readonly rule: string;
  readonly evening: IsoDate;
  readonly block: Omit<FocusBlock, 'id' | 'topicId'>;
  readonly changes: readonly FocusChange[];
  readonly askedAbout: boolean;
}

describe('the shared fixtures for the evening review', () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));

  it('has fixtures to run', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as Fixture;

    it(`${file}: ${fixture.rule}`, () => {
      const topic = aTopic();
      const block = aBlock(topic, fixture.block);
      const changes = fixture.changes.map((change) => ({ ...change, blockId: block.id }));
      const weeks = someWeeks({ topics: [topic], blocks: [block], changes });

      expect(blocksToReview(weeks, fixture.evening)).toHaveLength(fixture.askedAbout ? 1 : 0);
    });
  }
});
