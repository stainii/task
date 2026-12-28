import { describe, expect, it } from 'vitest';

import { doneChange, statusAfter, undoChange } from './focus-changes';

describe('undoing a focus change', () => {
  it('works for a change from a device whose clock is ahead', () => {
    const done = doneChange('block', new Date('2026-05-13T18:05:00Z'));

    const undo = undoChange(done, new Date('2026-05-13T18:00:00Z'));

    expect(undo.blockId).toBe('block');
    expect(statusAfter([done, undo])).toBe('OPEN');
  });
});
