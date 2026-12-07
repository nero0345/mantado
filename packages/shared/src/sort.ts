import { generateKeyBetween } from 'fractional-indexing';

function safeKey(fn: () => string): string {
  try {
    return fn();
  } catch {
    // Malformed keys from another client must never break the UI.
    return generateKeyBetween(null, null);
  }
}

/** Fractional index between two keys (null = open end). Moving an item changes only that item. */
export function sortKeyBetween(before: string | null | undefined, after: string | null | undefined): string {
  const a = before || null;
  const b = after || null;
  if (a !== null && b !== null && a >= b) return safeKey(() => generateKeyBetween(a, null));
  return safeKey(() => generateKeyBetween(a, b));
}

/** Key placing an item after all given keys. */
export function sortKeyAfterAll(keys: Iterable<string>): string {
  let max: string | null = null;
  for (const k of keys) if (k && (max === null || k > max)) max = k;
  return safeKey(() => generateKeyBetween(max, null));
}
