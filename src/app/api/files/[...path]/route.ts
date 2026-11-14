import type { NextRequest } from 'next/server'
import path from 'node:path'
import { downloadPrivate } from '@/lib/storage'
import { verifySignedValue } from '@/lib/security/tokens'

const TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
}

/**
 * Private files (consent forms, before/after originals) through a signed, expiring link from
 * signedPrivateUrl(): /api/files/<path>?t=<signature>. Only staff pages create these links.
 */
export async function GET(request: NextRequest, ctx: RouteContext<'/api/files/[...path]'>) {
  const { path: parts } = await ctx.params
  const relative = parts.join('/')
  if (verifySignedValue(request.nextUrl.searchParams.get('t') ?? '') !== relative) {
    return new Response('This link has expired.', { status: 403 })
  }
  const type = TYPES[path.extname(relative).toLowerCase()]
  const bytes = type ? await downloadPrivate(relative) : null
  if (!bytes) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': type!,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  })
}
