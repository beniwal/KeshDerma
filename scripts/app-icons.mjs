// Generates the mobile apps' icons and splash images from the transparent emblem master that
// scripts/brand-assets.mjs makes (assets/brand/print/keshderma-emblem.png, 710 px; no vector exists).
// Usage: node scripts/app-icons.mjs  (rerun scripts/brand-assets.mjs first if the logo changes)
//
// Per app, in mobile/apps/<app>/assets/:
//   icon.png             1024 px, opaque (Apple rejects transparent icons)
//   adaptive-icon.png    Android foreground, 1024 px transparent, artwork inside the 61% safe circle
//   adaptive-mono.png    Android 13+ themed icon (only the alpha is used)
//   splash.png           the splash image (shown 200 pt wide)
//   notification-icon.png  Android status-bar icon, 96 px, white on transparent
// and in mobile/apps/<app>/store/ (uploaded by hand in Google Play Console):
//   play-icon.png        512 px
//   feature-graphic.png  1024 × 500, the emblem and the "KeshDerma Clinic" wordmark on ivory
// The patient app is the emblem on white; the admin app puts it on a white disc on clinic green, so
// staff can tell the two apps apart on their home screen.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const emblemPath = path.join(root, 'assets/brand/print/keshderma-emblem.png')
const sourcePath = path.join(root, 'assets/brand/keshderma-logo-source.png')
const GREEN = '#0b3d1b'
const WHITE = '#ffffff'
const IVORY = '#fbf8f1'

/**
 * The emblem crop catches the tops of the "h" and "D" of the wordmark below it. They are clipped
 * here (bottom-left corner of the 710 px master); the ring's tail, further right, stays.
 */
async function cleanEmblem() {
  const { data, info } = await sharp(emblemPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  if (info.width !== 710) throw new Error(`Expected the 710 px emblem master, got ${info.width} px; check the clip below.`)
  for (let y = 681; y < info.height; y++) for (let x = 0; x < 410; x++) data[(y * info.width + x) * 4 + 3] = 0
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
}
const master = cleanEmblem()
const emblem = async (size) => sharp(await master).resize(size, size).png().toBuffer()
const disc = (size, fill = WHITE) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${fill}"/></svg>`)

/**
 * The "KeshDerma / CLINIC" wordmark and tagline from the 1254 px source (white background), with the
 * bottom of the emblem above it painted out (the leaves on the right belong to the wordmark).
 */
async function wordmark(width) {
  const { data, info } = await sharp(sourcePath).extract({ left: 105, top: 585, width: 1060, height: 385 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let y = 0; y < 110; y++) {
    for (let x = 0; x < 870; x++) if (y < 95 || (x >= 556 && x < 650)) data.fill(255, (y * info.width + x) * 3, (y * info.width + x) * 3 + 3)
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(width).png().toBuffer()
}

/** Google Play's feature graphic: the app's mark on the left, the wordmark on the right. */
async function featureGraphic(mark, file) {
  const composed = await sharp({ create: { width: 1024, height: 500, channels: 3, background: IVORY } })
    // Multiply keeps the wordmark's white background invisible on ivory.
    .composite([{ input: mark, left: 70, top: 70 }, { input: await wordmark(540), left: 450, top: 152, blend: 'multiply' }])
    .png()
    .toBuffer()
  // Google Play wants a 24-bit PNG (no alpha channel).
  await sharp(composed).removeAlpha().png({ compressionLevel: 9 }).toFile(file)
}

/** Layers centred on a square canvas; `background` null keeps it transparent. */
async function canvas(size, background, layers) {
  const composite = []
  for (const { input, size: s } of layers) composite.push({ input: await input, top: Math.round((size - s) / 2), left: Math.round((size - s) / 2) })
  const base = sharp({ create: { width: size, height: size, channels: 4, background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(composite)
  return background ? base.flatten({ background }).removeAlpha().png({ compressionLevel: 9 }) : base.png({ compressionLevel: 9 })
}

/** White silhouette of the emblem (Android uses only the alpha of status-bar and themed icons). */
async function silhouette(size, inner) {
  const { data, info } = await sharp(await emblem(inner)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 255
    // Faint anti-aliasing and the soft gold gradient would turn into grey haze; keep clear shapes.
    data[i + 3] = data[i + 3] < 64 ? 0 : Math.min(255, Math.round(data[i + 3] * 1.4))
  }
  const mark = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer()
  return canvas(size, null, [{ input: mark, size: inner }])
}

const out = (app, file) => path.join(root, 'mobile/apps', app, 'assets', file)
const store = (app, file) => path.join(root, 'mobile/apps', app, 'store', file)

async function main() {
  // Patient: the emblem on white, at about 80% of the icon (Apple's large grid circle).
  await (await canvas(1024, WHITE, [{ input: emblem(820), size: 820 }])).toFile(out('patient', 'icon.png'))
  await (await canvas(1024, null, [{ input: emblem(600), size: 600 }])).toFile(out('patient', 'adaptive-icon.png'))
  await (await canvas(512, null, [{ input: emblem(512), size: 512 }])).toFile(out('patient', 'splash.png'))

  // Admin: a white disc on clinic green.
  await (await canvas(1024, GREEN, [{ input: disc(860), size: 860 }, { input: emblem(740), size: 740 }])).toFile(out('admin', 'icon.png'))
  await (await canvas(1024, null, [{ input: disc(620), size: 620 }, { input: emblem(530), size: 530 }])).toFile(out('admin', 'adaptive-icon.png'))
  await (await canvas(512, null, [{ input: disc(512), size: 512 }, { input: emblem(440), size: 440 }])).toFile(out('admin', 'splash.png'))

  for (const app of ['patient', 'admin']) {
    await (await silhouette(1024, 600)).toFile(out(app, 'adaptive-mono.png'))
    await (await silhouette(96, 88)).toFile(out(app, 'notification-icon.png'))
    await mkdir(store(app, ''), { recursive: true })
    await sharp(out(app, 'icon.png')).resize(512).png({ compressionLevel: 9 }).toFile(store(app, 'play-icon.png'))
  }
  await featureGraphic(await emblem(360), store('patient', 'feature-graphic.png'))
  const adminMark = await (await canvas(360, null, [{ input: disc(360, GREEN), size: 360 }, { input: disc(316), size: 316 }, { input: emblem(272), size: 272 }])).toBuffer()
  await featureGraphic(adminMark, store('admin', 'feature-graphic.png'))
  console.log('App icons written to mobile/apps/{admin,patient}/assets, store graphics to mobile/apps/{admin,patient}/store')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
