import { describe, expect, it } from 'vitest';

import { spelledAs, spellingsOf } from './context-spelling';

describe('one spelling per context', () => {
  it('ignores capitals and outer spaces', () => {
    expect(spellingsOf(['Guitar', 'guitar', ' Guitar '])).toEqual(['Guitar']);
  });

  it('keeps accents apart', () => {
    expect(spellingsOf(['Coördinatie', 'Coordinatie'])).toHaveLength(2);
  });

  it('shows the most used spelling', () => {
    expect(spellingsOf(['Guitar', 'guitar', 'guitar'])).toEqual(['guitar']);
  });

  it('settles a tie the same way whatever the order', () => {
    expect(spellingsOf(['guitar', 'Guitar'])).toEqual(['Guitar']);
    expect(spellingsOf(['Guitar', 'guitar'])).toEqual(['Guitar']);
  });

  it('leaves a variable its capitals, because its name is case-sensitive', () => {
    expect(spellingsOf(['${Band}', '${band}'])).toHaveLength(2);
  });

  it('takes over an existing spelling, and trims a new one', () => {
    expect(spelledAs(['Guitar'], ' GUITAR ')).toBe('Guitar');
    expect(spelledAs(['Guitar'], ' Piano ')).toBe('Piano');
  });
});
