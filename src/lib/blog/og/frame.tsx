import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { CSSProperties, ReactNode } from 'react'

/*
 * Shared pieces for generated Open Graph images (next/og). Fonts and the emblem are local files
 * that never change per request, so they are read once at module scope.
 *
 * The OG renderer cannot shape Devanagari (conjuncts and vowel signs break), so images use Latin
 * text only; Hindi pages fall back to the English title or the brand line.
 */
const root = process.cwd()
const [cormorantMedium, cormorantSemiBold, cormorantItalic, manrope, emblem] = await Promise.all([
  readFile(join(root, 'src/lib/blog/og/fonts/CormorantGaramond-Medium.ttf')),
  readFile(join(root, 'src/lib/blog/og/fonts/CormorantGaramond-SemiBold.ttf')),
  readFile(join(root, 'src/lib/blog/og/fonts/CormorantGaramond-MediumItalic.ttf')),
  readFile(join(root, 'src/lib/blog/og/fonts/Manrope-SemiBold.ttf')),
  readFile(join(root, 'public/brand/emblem.png'), 'base64'),
])

export const OG_SIZE = { width: 1200, height: 630 }
export const OG_CONTENT_TYPE = 'image/png'

export const ogFonts = [
  { name: 'Cormorant', data: cormorantMedium, weight: 500 as const, style: 'normal' as const },
  { name: 'Cormorant', data: cormorantSemiBold, weight: 600 as const, style: 'normal' as const },
  { name: 'Cormorant', data: cormorantItalic, weight: 500 as const, style: 'italic' as const },
  { name: 'Manrope', data: manrope, weight: 600 as const, style: 'normal' as const },
]

export const emblemSrc = `data:image/png;base64,${emblem}`

export const OG = {
  ivory: '#fbf8f1',
  cream: '#f4f0e6',
  green950: '#062a12',
  green900: '#0b3d1b',
  green700: '#1e6232',
  gold700: '#8e6210',
  gold500: '#c09024',
  gold200: '#eedcaa',
  muted: '#5b5f58',
}

/** Leaf sprig drawn with plain shapes (no SVG paths needed by the renderer beyond <svg>). */
export function OgSprig({ color, style }: { color: string; style?: CSSProperties }) {
  return (
    <svg width="200" height="320" viewBox="0 0 200 320" style={style}>
      <path d="M100 318 C 98 240 102 160 100 20" stroke={color} strokeWidth="1.4" fill="none" />
      {[40, 80, 120, 160, 200, 240].map((y) => (
        <g key={y}>
          <path d={`M100 ${y + 20} C 78 ${y + 18} 58 ${y + 2} 52 ${y - 22} C 76 ${y - 20} 96 ${y - 2} 100 ${y + 20} Z`} fill={color} />
          <path d={`M100 ${y + 40} C 122 ${y + 38} 142 ${y + 22} 148 ${y - 2} C 124 ${y} 104 ${y + 18} 100 ${y + 40} Z`} fill={color} fillOpacity="0.7" />
        </g>
      ))}
    </svg>
  )
}

/** "KeshDerma" wordmark with the tracked "CLINIC" line. */
export function OgWordmark({ size = 54, center }: { size?: number; center?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: center ? 'center' : 'flex-start', lineHeight: 1 }}>
      <div style={{ display: 'flex', fontFamily: 'Cormorant', fontWeight: 600, fontSize: size, letterSpacing: -0.5 }}>
        <span style={{ color: OG.green900 }}>Kesh</span>
        <span style={{ color: OG.gold700 }}>Derma</span>
      </div>
      <div style={{ display: 'flex', marginTop: 8, fontFamily: 'Manrope', fontSize: size * 0.22, letterSpacing: size * 0.13, color: OG.green900, opacity: 0.8 }}>CLINIC</div>
    </div>
  )
}

/** Ivory card with a thin green/gold frame, used by every generated image. */
export function OgFrame({ children, accent = OG.green900 }: { children: ReactNode; accent?: string }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', background: OG.ivory, padding: 28 }}>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flex: 1,
          border: `2px solid ${accent}`,
          borderRadius: 28,
          padding: 6,
        }}
      >
        <div style={{ position: 'relative', display: 'flex', flex: 1, border: `1px solid ${OG.gold500}`, borderRadius: 22, overflow: 'hidden' }}>{children}</div>
      </div>
    </div>
  )
}
