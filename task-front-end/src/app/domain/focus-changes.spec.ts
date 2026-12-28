import { describe, expect, it } from 'vitest';

import { blockChange, outcomeAfter, undoChange } from './focus-changes';
import { aChange } from './focus.mother';

describe('a new focus change', () => {
  const ahead = aChange({ blockId: 'block', dateTime: '2026-05-13T18:05:00Z' });
  const now = new Date('2026-05-13T18:00:00Z');

  it('wins from an earlier one of a device whose clock is ahead', () => {
    const reopened = blockChange('block', { status: 'OPEN' }, [ahead], now);

    expect(outcomeAfter([ahead, reopened]).status).toBe('OPEN');
  });

  it('undoes one of a device whose clock is ahead', () => {
    const undo = undoChange(ahead, now);

    expect(undo.blockId).toBe('block');
    expect(outcomeAfter([ahead, undo]).status).toBe('OPEN');
  });
});
