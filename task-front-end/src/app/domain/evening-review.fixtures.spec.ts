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

/** The ids that the changes in the files have. */
const ASKED_ABOUT = '00000000-0000-4000-8000-0000000000aa';
const ANOTHER = '00000000-0000-4000-8000-0000000000bb';

interface Fixture {
  readonly rule: string;
  readonly evening: IsoDate;
  readonly block: Omit<FocusBlock, 'id' | 'definitionId' | 'topicId'>;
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
      const block = aBlock(topic, { ...fixture.block, id: ASKED_ABOUT });
      const other = aBlock(topic, { id: ANOTHER, day: '2026-05-11', start: null, label: 'Monday' });
      const { changes } = fixture;
      const weeks = someWeeks({ topics: [topic], blocks: [block, other], changes });

      expect(blocksToReview(weeks, fixture.evening)).toHaveLength(fixture.askedAbout ? 1 : 0);
    });
  }
});
