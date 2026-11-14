import { revalidateTag } from 'next/cache'
import { env } from '@/lib/env'
import { TAGS } from '@/lib/cache-tags'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { safeEqual, sha256 } from '@/lib/security/tokens'

/**
 * Publishes scheduled blog posts whose publish time has passed (pg_cron "kd-publish-scheduled",
 * every 15 minutes). Auth: `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = env.cronSecret
  const header = request.headers.get('authorization') ?? ''
  // Hash both sides so the comparison is constant time regardless of input length.
  if (!secret || !safeEqual(sha256(header), sha256(`Bearer ${secret}`))) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  const { data, error } = await serviceDb()
    .from('blog_posts')
    .update({ status: 'published' })
    .eq('status', 'scheduled')
    .lte('published_at', new Date().toISOString())
    .select('id, slug, locale')
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 })

  const published = data ?? []
  if (published.length) {
    revalidateTag(TAGS.blog, 'max')
    for (const slug of new Set(published.map((p) => p.slug))) revalidateTag(TAGS.blogPost(slug), 'max')
    await Promise.all(published.map((p) => audit(null, 'blog.publish_scheduled', 'blog_post', p.id, { after: { status: 'published', slug: p.slug, locale: p.locale } })))
  }
  return Response.json({ ok: true, published: published.map((p) => ({ slug: p.slug, locale: p.locale })) })
}
