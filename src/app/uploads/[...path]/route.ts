import fs from 'node:fs/promises'
import path from 'node:path'
import { UPLOAD_DIR } from '@/lib/db/connection'
import { resolveIn } from '@/lib/storage'

const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
}

/** Serves public images saved by src/lib/storage.ts. They live in DATA_DIR, outside /public, so they survive deploys. */
export async function GET(_req: Request, ctx: RouteContext<'/uploads/[...path]'>) {
  const { path: parts } = await ctx.params
  const file = resolveIn(UPLOAD_DIR, parts.join('/'))
  const type = file && TYPES[path.extname(file).toLowerCase()]
  if (!file || !type) return new Response('Not found', { status: 404 })
  try {
    const data = await fs.readFile(file)
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' },
    })
  } catch {
    return new Response('Not found', { status: 404 })
  }
}
