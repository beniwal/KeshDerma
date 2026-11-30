/**
 * File serving: public images under /uploads and private patient documents (consent forms,
 * before/after originals, invoices) under /api/files behind short-lived signed links. These tests
 * attack both routes directly: path traversal, links re-pointed at another file, missing or forged
 * signatures, and file types that must never be served.
 */
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { PRIVATE_DIR, UPLOAD_DIR } from '@/lib/db/connection'
import { downloadPrivate, resolveIn, signedPrivateUrl } from '@/lib/storage'
import { signValue } from '@/lib/security/tokens'
import { GET as privateFile } from '@/app/api/files/[...path]/route'
import { GET as publicFile } from '@/app/uploads/[...path]/route'

const CONSENT = 'consents/2026-01/a.pdf'
const OTHER = 'consents/2026-01/b.pdf'

function put(root: string, relative: string, body: string) {
  const file = path.join(root, relative)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, body)
}

beforeAll(() => {
  put(PRIVATE_DIR, CONSENT, '%PDF-consent-a')
  put(PRIVATE_DIR, OTHER, '%PDF-consent-b')
  put(PRIVATE_DIR, 'results/2026-01/x.html', '<script>alert(1)</script>')
  put(UPLOAD_DIR, 'blog/cover.webp', 'webp-bytes')
  put(UPLOAD_DIR, 'blog/page.html', '<script>alert(1)</script>')
  put(UPLOAD_DIR, 'blog/image.svg', '<svg onload="alert(1)"/>')
  // A sibling folder whose name starts with "private": a naive startsWith(root) check would let it through.
  put(path.dirname(PRIVATE_DIR), 'private-evil/secret.pdf', '%PDF-secret')
  put(path.dirname(PRIVATE_DIR), 'keshderma.pdf', '%PDF-outside')
})

describe('resolveIn', () => {
  const root = '/srv/data/private'
  it('keeps paths inside the folder', () => {
    expect(resolveIn(root, 'consents/a.pdf')).toBe('/srv/data/private/consents/a.pdf')
    expect(resolveIn(root, 'consents/../results/a.pdf')).toBe('/srv/data/private/results/a.pdf')
  })

  it('refuses anything that steps outside, or is the folder itself', () => {
    for (const bad of ['../keshderma.db', 'consents/../../keshderma.db', '/etc/passwd', '../private-evil/x.pdf', '.', '', 'a/../..']) {
      expect(resolveIn(root, bad), bad).toBeNull()
    }
  })
})

describe('private storage helpers', () => {
  it('read inside private storage only', async () => {
    expect((await downloadPrivate(CONSENT))?.toString()).toBe('%PDF-consent-a')
    expect(await downloadPrivate('../keshderma.pdf')).toBeNull()
    expect(await downloadPrivate('../private-evil/secret.pdf')).toBeNull()
  })

  it('never sign a link to a path outside private storage', async () => {
    expect(await signedPrivateUrl('../keshderma.pdf')).toBeNull()
    expect(await signedPrivateUrl(CONSENT)).toMatch(/^\/api\/files\/consents\/2026-01\/a\.pdf\?t=/)
  })
})

/** Calls /api/files like Next does: the path arrives already split and decoded. */
async function getPrivate(relative: string, token: string | null) {
  const url = new URL(`http://localhost/api/files/${relative}`)
  if (token !== null) url.searchParams.set('t', token)
  return privateFile(new NextRequest(url), { params: Promise.resolve({ path: relative.split('/') }) })
}

describe('GET /api/files (private documents)', () => {
  it('serves the file a valid link was signed for, privately and without sniffing', async () => {
    const res = await getPrivate(CONSENT, signValue(CONSENT, 60))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('%PDF-consent-a')
    expect(res.headers.get('content-type')).toBe('application/pdf')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toContain('no-store')
  })

  it('serves a link built by signedPrivateUrl', async () => {
    const link = new URL((await signedPrivateUrl(CONSENT))!, 'http://localhost')
    expect((await getPrivate(CONSENT, link.searchParams.get('t'))).status).toBe(200)
  })

  it('refuses no link, an expired link, a forged one, or one signed for another file', async () => {
    expect((await getPrivate(CONSENT, null)).status).toBe(403)
    expect((await getPrivate(CONSENT, '')).status).toBe(403)
    expect((await getPrivate(CONSENT, signValue(CONSENT, -1))).status).toBe(403)
    expect((await getPrivate(CONSENT, `${CONSENT}.9999999999.${'0'.repeat(32)}`)).status).toBe(403)
    expect((await getPrivate(OTHER, signValue(CONSENT, 60))).status).toBe(403)
  })

  it('does not let a signed link reach outside private storage', async () => {
    for (const p of ['../keshderma.pdf', '../private-evil/secret.pdf', 'consents/../../keshderma.pdf']) {
      const res = await getPrivate(p, signValue(p, 60))
      expect(res.status, p).toBe(404)
    }
  })

  it('never serves types outside the allow-list (no HTML or SVG that could run script)', async () => {
    const p = 'results/2026-01/x.html'
    expect((await getPrivate(p, signValue(p, 60))).status).toBe(404)
  })
})

async function getPublic(relative: string) {
  return publicFile(new Request(`http://localhost/uploads/${relative}`), { params: Promise.resolve({ path: relative.split('/') }) })
}

describe('GET /uploads (public images)', () => {
  it('serves images with nosniff', async () => {
    const res = await getPublic('blog/cover.webp')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('never serves HTML or SVG, even when such a file exists', async () => {
    expect((await getPublic('blog/page.html')).status).toBe(404)
    expect((await getPublic('blog/image.svg')).status).toBe(404)
  })

  it('cannot read private documents or anything else outside the uploads folder', async () => {
    for (const p of ['../private/consents/2026-01/a.pdf', '../keshderma.pdf', '../keshderma.db', '../../etc/passwd', 'missing.webp']) {
      expect((await getPublic(p)).status, p).toBe(404)
    }
  })
})
