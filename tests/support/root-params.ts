/**
 * Stand-in for `next/root-params`, which only the Next.js compiler can provide. Server code that
 * reads the locale this way (src/i18n/dictionaries.ts) gets English in tests.
 */
export async function locale(): Promise<string> {
  return 'en'
}
