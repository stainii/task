import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { BlockStatus, FocusChange, statusAfter } from './focus-changes';

/** Runs `/focus-fixtures/` against the TypeScript rules. The back end runs the same files. */

const FIXTURES = resolve(process.cwd(), '..', 'focus-fixtures');

interface Fixture {
  readonly rule: string;
  readonly changes: readonly FocusChange[];
  readonly expected: { readonly status: BlockStatus };
}

describe('the shared focus fixtures', () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith('.json'));

  it('has fixtures to run', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const { rule, changes, expected } = JSON.parse(
      readFileSync(join(FIXTURES, file), 'utf8'),
    ) as Fixture;

    it(`${file}: ${rule}`, () => {
      const reversed = [...changes].reverse();
      const rotated = [...changes.slice(-1), ...changes.slice(0, -1)];

      for (const arrived of [changes, reversed, rotated]) {
        expect(statusAfter(arrived)).toBe(expected.status);
      }
    });
  }
});
