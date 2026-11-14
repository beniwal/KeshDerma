// Screenshot helper for local review: node scripts/shot.mjs <url> <out.png> [width] [height] [fullPage]
import { chromium } from '@playwright/test'
const [url, out, w = '1280', h = '900', full = 'true'] = process.argv.slice(2)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 })
await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForTimeout(400)
await page.screenshot({ path: out, fullPage: full === 'true' })
await browser.close()
