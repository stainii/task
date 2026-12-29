import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BlockNow, blocksNow, FocusBlock } from './focus';
import { FocusChange } from './focus-changes';
import { aBlock, aTopic, someWeeks } from './focus.mother';

/** Runs `/focus-fixtures/together/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures', 'together');

type Planned = Pick<FocusBlock, 'id' | 'definitionId' | 'topicId' | 'day' | 'start'>;

interface Fixture {
  readonly rule: string;
  readonly blocks: readonly Planned[];
  readonly changes: readonly FocusChange[];
  readonly expected: readonly (Planned & Pick<BlockNow, 'status' | 'reason'>)[];
}

describe('the shared fixtures for blocks that say something about each other', () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));

  it('has fixtures to run', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const fixture = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as Fixture;

    it(`${file}: ${fixture.rule}`, () => {
      const topics = fixture.blocks.map(({ topicId }) => aTopic({ id: topicId }));
      const blocks = fixture.blocks.map((planned) => aBlock(topics[0], planned));
      const { changes, expected } = fixture;
      const reversed = [...changes].reverse();
      const rotated = [...changes.slice(-1), ...changes.slice(0, -1)];

      for (const arrived of [changes, reversed, rotated]) {
        const now = blocksNow(someWeeks({ topics, blocks, changes: arrived }));

        expect(
          now.map(({ block: { id, definitionId, topicId, day, start }, status, reason }) => ({
            id,
            status,
            reason,
            definitionId,
            topicId,
            day,
            start,
          })),
        ).toEqual(expected);
      }
    });
  }
});
