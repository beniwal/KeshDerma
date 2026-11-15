import 'server-only'
import { revalidateTag } from 'next/cache'

/**
 * Marks public cached data stale after an app change (route handlers can't use updateTag). Outside
 * a Next.js request, as in tests, there is no cache to invalidate, so that one error is ignored.
 */
export function invalidateTags(...tags: string[]): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag, 'max')
    } catch (err) {
      if (!(err instanceof Error && err.message.includes('static generation store missing'))) throw err
    }
  }
}
