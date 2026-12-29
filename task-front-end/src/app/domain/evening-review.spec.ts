import { describe, expect, it } from 'vitest';

import { blocksToReview, eveningToReview } from './evening-review';
import { minuteOf } from './focus';
import { aBlock, aTopic, someWeeks } from './focus.mother';

describe('the evening that is reviewed', () => {
  it.each([
    ['today from 21:00', '2026-05-13', '21:00', '2026-05-13'],
    ['still the same evening after midnight', '2026-05-14', '00:10', '2026-05-13'],
    ['yesterday until 21:00', '2026-05-14', '20:59', '2026-05-13'],
    ['the Sunday that ends the week', '2026-05-17', '23:59', '2026-05-17'],
    ['none on a Monday, because the week of Sunday is over', '2026-05-18', '00:00', null],
    ['the Monday itself from 21:00', '2026-05-18', '21:00', '2026-05-18'],
  ])('is %s', (_, today, now, evening) => {
    expect(eveningToReview(today, minuteOf(now))).toBe(evening);
  });
});

/** Which blocks count is in `/focus-fixtures/review/`. */
it('asks about the blocks in the order of the day', () => {
  const topic = aTopic();
  const evening = aBlock(topic, { start: '18:00' });
  const morning = aBlock(topic, { start: '07:15' });
  const weeks = someWeeks({ topics: [topic], blocks: [evening, morning] });

  expect(blocksToReview(weeks, '2026-05-13').map(({ block }) => block.id)).toEqual([
    morning.id,
    evening.id,
  ]);
});
