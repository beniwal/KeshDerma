import { ImageResponse } from 'next/og'
import { isLocale } from '@/i18n/config'
import { tx } from '@/lib/i18n-text'
import { getPost } from '@/lib/data/blog'
import { hasDevanagari } from '@/lib/blog/listing'
import { OG, OG_CONTENT_TYPE, OG_SIZE, OgFrame, OgSprig, OgWordmark, emblemSrc, ogFonts } from '@/lib/blog/og/frame'

export const alt = 'KeshDerma Clinic blog article'
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE

const accent = { kesh: OG.green900, derma: OG.gold700, both: OG.green900 } as const

/** Per-article share image: the title on the brand frame, coloured by the post's sub-brand. */
export default async function Image({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale: raw, slug } = await params
  const locale = isLocale(raw) ? raw : 'en'
  const result = await getPost(slug, locale)
  const post = result?.post
  // Latin text only (see og/frame.tsx): Hindi posts use the English title when there is one.
  const title = post ? (hasDevanagari(post.title) ? (result?.englishTitle ?? null) : post.title) : null
  const category = post?.categories[0] ? tx(post.categories[0].name, 'en') : 'Journal'
  const brand = post?.brand ?? 'both'
  const color = accent[brand]
  const titleSize = !title ? 64 : title.length > 80 ? 52 : title.length > 55 ? 60 : 70

  return new ImageResponse(
    (
      <OgFrame accent={color}>
        <div style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 300, display: 'flex', background: brand === 'derma' ? '#fbf5e6' : '#eff5ec' }} />
        <OgSprig color={color} style={{ position: 'absolute', right: 50, top: -20, width: 300, height: 480, opacity: 0.12 }} />
        <div style={{ position: 'absolute', right: 86, bottom: 70, display: 'flex', padding: 8, borderRadius: 999, background: OG.ivory, border: `2px solid ${OG.gold200}` }}>
          <img src={emblemSrc} width={150} height={150} alt="" style={{ borderRadius: 999 }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1, padding: '56px 380px 52px 64px' }}>
          <div style={{ display: 'flex', alignItems: 'center', fontFamily: 'Manrope', fontSize: 19, letterSpacing: 5, color: brand === 'derma' ? OG.gold700 : OG.green700 }}>
            <div style={{ width: 36, height: 2, marginRight: 16, background: OG.gold500 }} />
            {category.toUpperCase()}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Cormorant', fontWeight: 600, fontSize: titleSize, lineHeight: 1.06, color: OG.green950, letterSpacing: -0.5 }}>
            {title ?? 'Notes on hair, skin & Ayurveda'}
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <OgWordmark size={44} />
            <div style={{ display: 'flex', fontFamily: 'Manrope', fontSize: 16, letterSpacing: 2, color: OG.muted }}>
              {locale === 'hi' ? 'HINDI · DOCTOR-REVIEWED' : 'DOCTOR-REVIEWED ARTICLE'}
            </div>
          </div>
        </div>
      </OgFrame>
    ),
    { ...size, fonts: ogFonts },
  )
}
