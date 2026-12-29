import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { blocksNow, FocusBlock } from './focus';
import { FocusChange, StatusNow } from './focus-changes';
import { aBlock, aTopic, someWeeks } from './focus.mother';

/** Runs `/focus-fixtures/together/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures', 'together');

type Ids = Pick<FocusBlock, 'id' | 'definitionId' | 'topicId'>;

interface Fixture {
  readonly rule: string;
  readonly blocks: readonly Ids[];
  readonly changes: readonly FocusChange[];
  readonly expected: readonly (Ids & { readonly status: StatusNow })[];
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
      const blocks = fixture.blocks.map((ids) => aBlock(topics[0], ids));
      const { changes, expected } = fixture;
      const reversed = [...changes].reverse();
      const rotated = [...changes.slice(-1), ...changes.slice(0, -1)];

      for (const arrived of [changes, reversed, rotated]) {
        const now = blocksNow(someWeeks({ topics, blocks, changes: arrived }));

        expect(
          now.map(({ block: { id, definitionId, topicId }, status, reason }) => {
            expect(status === 'NOT_DONE' || reason === null).toBe(true);
            return { id, status, definitionId, topicId };
          }),
        ).toEqual(expected);
      }
    });
  }
});
