import { revalidateTag } from 'next/cache'
import { env } from '@/lib/env'
import { TAGS } from '@/lib/cache-tags'
import { refreshReviews } from '@/lib/reviews/google'
import { safeEqual, sha256 } from '@/lib/security/tokens'

/**
 * Scheduled refresh of the Google rating and reviews (every six hours, from src/lib/scheduler.ts).
 * Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = env.cronSecret
  const header = request.headers.get('authorization') ?? ''
  // Hash both sides so the comparison is constant time regardless of input length.
  if (!secret || !safeEqual(sha256(header), sha256(`Bearer ${secret}`))) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const result = await refreshReviews()
  if (result.ok) revalidateTag(TAGS.reviews, 'max')
  return Response.json(result, { status: result.ok ? 200 : 502 })
}
