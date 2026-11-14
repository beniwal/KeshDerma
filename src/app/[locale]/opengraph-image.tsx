import { ImageResponse } from 'next/og'
import { OG, OG_CONTENT_TYPE, OG_SIZE, OgFrame, OgSprig, OgWordmark, emblemSrc, ogFonts } from '@/lib/blog/og/frame'

export const alt = 'KeshDerma Clinic – Complete Hair & Skin Care with Ayurveda'
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE

/** Default share image for every public page (pages can add their own opengraph-image). */
export default async function Image() {
  return new ImageResponse(
    (
      <OgFrame>
        <OgSprig color={OG.green900} style={{ position: 'absolute', right: 40, top: -30, width: 330, height: 530, opacity: 0.07 }} />
        <OgSprig color={OG.gold500} style={{ position: 'absolute', left: -40, bottom: -120, width: 220, height: 352, opacity: 0.12, transform: 'rotate(-18deg)' }} />
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <img src={emblemSrc} width={190} height={190} alt="" style={{ borderRadius: 999 }} />
          <div style={{ display: 'flex', marginTop: 26 }}>
            <OgWordmark size={92} center />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 26 }}>
            <div style={{ width: 70, height: 1, background: OG.gold500 }} />
            <div style={{ width: 9, height: 9, margin: '0 16px', borderRadius: 9, background: OG.gold500 }} />
            <div style={{ width: 70, height: 1, background: OG.gold500 }} />
          </div>
          <div style={{ display: 'flex', marginTop: 22, fontFamily: 'Cormorant', fontStyle: 'italic', fontWeight: 500, fontSize: 40, color: OG.green900 }}>
            Complete Hair &amp; Skin Care with Ayurveda
          </div>
          <div style={{ display: 'flex', marginTop: 18, fontFamily: 'Manrope', fontSize: 17, letterSpacing: 5, color: OG.gold700 }}>
            KESH · HAIR CARE &nbsp;&nbsp;|&nbsp;&nbsp; DERMA · SKIN CARE
          </div>
        </div>
      </OgFrame>
    ),
    { ...size, fonts: ogFonts },
  )
}
