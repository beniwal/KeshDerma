import { revalidateTag } from 'next/cache'
import { and, eq, inArray, lte } from 'drizzle-orm'
import { env } from '@/lib/env'
import { TAGS } from '@/lib/cache-tags'
import { db, blog_posts } from '@/lib/db'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import { errorMessage } from '@/lib/db/errors'
import { audit } from '@/lib/audit'
import { safeEqual, sha256 } from '@/lib/security/tokens'

/**
 * Publishes scheduled blog posts whose publish time has passed (src/lib/scheduler.ts calls it
 * every 15 minutes). Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = env.cronSecret
  const header = request.headers.get('authorization') ?? ''
  // Hash both sides so the comparison is constant time regardless of input length.
  if (!secret || !safeEqual(sha256(header), sha256(`Bearer ${secret}`))) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  let published: { id: string; slug: string; locale: string }[]
  try {
    const now = iso()
    const due = and(eq(blog_posts.status, 'scheduled'), lte(blog_posts.published_at, now))
    // Claim the due posts under a lock, so two overlapping runs never publish (and audit) one twice.
    published = await withTx(db, async (tx) => {
      const rows = await tx
        .select({ id: blog_posts.id, slug: blog_posts.slug, locale: blog_posts.locale })
        .from(blog_posts)
        .where(due)
        .for('update')
      if (!rows.length) return []
      await tx
        .update(blog_posts)
        .set({ status: 'published' })
        .where(and(inArray(blog_posts.id, rows.map((r) => r.id)), due))
      return rows
    })
  } catch (e) {
    return Response.json({ ok: false, error: errorMessage(e) }, { status: 500 })
  }

  if (published.length) {
    revalidateTag(TAGS.blog, 'max')
    for (const slug of new Set(published.map((p) => p.slug))) revalidateTag(TAGS.blogPost(slug), 'max')
    await Promise.all(published.map((p) => audit(null, 'blog.publish_scheduled', 'blog_post', p.id, { after: { status: 'published', slug: p.slug, locale: p.locale } })))
  }
  return Response.json({ ok: true, published: published.map((p) => ({ slug: p.slug, locale: p.locale })) })
}
