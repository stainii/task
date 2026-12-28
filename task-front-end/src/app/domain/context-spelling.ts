/**
 * When two spellings are one context, and which spelling the app shows (`CONTEXT.md`, **Context**).
 *
 * **The only place contexts are compared.** `LocalStore` applies it to every task and template it
 * hands out, so past the store one context has one spelling and `===` is enough.
 *
 * It never touches the fold: a patch keeps the value as it was sent, and only the reading changes.
 */

/**
 * What two spellings of one context have in common: capitals and outer spaces do not count,
 * accents do.
 *
 * A template's context may hold a `${variable}`, whose name is case-sensitive. Such a context keeps
 * its capitals, because respelling it would ask for a different variable.
 */
function keyOf(context: string): string {
  const trimmed = context.trim();
  return trimmed.includes('${') ? trimmed : trimmed.toLowerCase();
}

/**
 * One spelling per context, alphabetically, from every spelling in use.
 *
 * The most used spelling wins. A tie goes to the one that sorts first by character code, so two
 * devices holding the same data show the same word.
 */
export function spellingsOf(inUse: readonly string[]): string[] {
  const counts = new Map<string, Map<string, number>>();
  for (const context of inUse) {
    const spelling = context.trim();
    const spellings = counts.get(keyOf(context)) ?? new Map<string, number>();
    spellings.set(spelling, (spellings.get(spelling) ?? 0) + 1);
    counts.set(keyOf(context), spellings);
  }
  return [...counts.values()].map(mostUsed).sort((a, b) => a.localeCompare(b));
}

function mostUsed(spellings: ReadonlyMap<string, number>): string {
  return [...spellings].reduce((best, next) =>
    next[1] > best[1] || (next[1] === best[1] && next[0] < best[0]) ? next : best,
  )[0];
}

/** The existing spelling of this context, or the context itself, trimmed, when it is new. */
export function spelledAs(existing: readonly string[], context: string): string {
  const key = keyOf(context);
  return existing.find((spelling) => keyOf(spelling) === key) ?? context.trim();
}
