// Generates web brand assets from the client's logo PNG (white background, no alpha).
// Usage: node scripts/brand-assets.mjs [path/to/source.png]
// Outputs to public/brand/ and src/app/ (icon.png, apple-icon.png), plus full-resolution
// transparent print masters in assets/brand/print/.
// The 1254 px PNG is the only master the clinic has (no vector). If a vector or larger master
// is ever made, replace the source and rerun.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const source = process.argv[2] ?? path.join(root, 'assets/brand/keshderma-logo-source.png')
const out = (p) => path.join(root, p)

// Emblem (circle with the two faces) region inside the 1254×1254 source.
const EMBLEM = { left: 259, top: 18, width: 710, height: 674 }

/**
 * "Color to alpha" against white: makes the white background transparent while keeping
 * anti-aliased edges and the soft gold gradient exact when composited back on white.
 */
async function whiteToAlpha(input) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const a = Math.max(255 - r, 255 - g, 255 - b) / 255
    if (a <= 0.02) {
      data[i + 3] = 0
      continue
    }
    data[i] = Math.round(255 - (255 - r) / a)
    data[i + 1] = Math.round(255 - (255 - g) / a)
    data[i + 2] = Math.round(255 - (255 - b) / a)
    data[i + 3] = Math.round(a * 255)
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png()
}

async function main() {
  await mkdir(out('public/brand'), { recursive: true })

  // Full logo: transparent version for ivory backgrounds, plus a web-sized copy.
  const fullAlpha = await (await whiteToAlpha(source)).toBuffer()
  await sharp(fullAlpha).resize(800).png({ compressionLevel: 9 }).toFile(out('public/brand/logo-full.png'))
  await sharp(fullAlpha).resize(800).webp({ quality: 90 }).toFile(out('public/brand/logo-full.webp'))
  // Print masters at the source's full resolution (transparent). No vector master exists.
  await mkdir(out('assets/brand/print'), { recursive: true })
  await sharp(fullAlpha).png({ compressionLevel: 9 }).toFile(out('assets/brand/print/keshderma-logo-full.png'))

  // Emblem crop, padded to a square.
  const emblemRaw = await sharp(source).extract(EMBLEM).toBuffer()
  const side = Math.max(EMBLEM.width, EMBLEM.height)
  const emblemSquare = await sharp(emblemRaw)
    .extend({
      top: Math.floor((side - EMBLEM.height) / 2),
      bottom: Math.ceil((side - EMBLEM.height) / 2),
      left: Math.floor((side - EMBLEM.width) / 2),
      right: Math.ceil((side - EMBLEM.width) / 2),
      background: '#ffffff',
    })
    .png()
    .toBuffer()
  const emblemAlpha = await (await whiteToAlpha(emblemSquare)).toBuffer()
  await sharp(emblemAlpha).resize(256).png({ compressionLevel: 9 }).toFile(out('public/brand/emblem.png'))
  await sharp(emblemAlpha).resize(512).webp({ quality: 90 }).toFile(out('public/brand/emblem-512.webp'))
  await sharp(emblemAlpha).resize(128).png().toFile(out('public/brand/emblem-128.png'))
  await sharp(emblemAlpha).png({ compressionLevel: 9 }).toFile(out('assets/brand/print/keshderma-emblem.png'))

  // App icons: emblem on white with a little padding (icons should not be transparent on iOS).
  const icon = async (size, pad, file) => {
    const mark = await sharp(emblemAlpha).resize(size - pad * 2, size - pad * 2).png().toBuffer()
    await sharp({ create: { width: size, height: size, channels: 4, background: '#ffffff' } })
      .composite([{ input: mark, top: pad, left: pad }])
      .png()
      .toFile(out(file))
  }
  await icon(512, 28, 'src/app/icon.png')
  await icon(180, 12, 'src/app/apple-icon.png')
  await icon(192, 12, 'public/brand/icon-192.png')
  await icon(512, 28, 'public/brand/icon-512.png')

  console.log('Brand assets written to public/brand and src/app')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
