/** After signing in, staff go only to a page inside the admin panel: never to another site. */
import { describe, expect, it } from 'vitest'
import { safeNext } from '@/lib/auth/next-path'

describe('safeNext', () => {
  it('keeps admin paths, with their query and hash', () => {
    for (const p of ['/admin', '/admin/', '/admin/patients', '/admin/appointments/123?tab=notes', '/admin#top']) {
      expect(safeNext(p), p).toBe(p)
    }
  })

  it('sends everything else to /admin', () => {
    for (const p of [
      'https://evil.example/admin/login',
      '//evil.example/admin',
      '/\\evil.example',
      '/admin\\@evil.example',
      '/admin.evil.example',
      '/administrator',
      '/admin%2f..%2f..%2fevil',
      '/en/book',
      'javascript:alert(1)',
      '/admin/\u0000x',
      '/admin/\nx',
      '',
    ]) {
      expect(safeNext(p), p).toBe('/admin')
    }
    expect(safeNext(undefined)).toBe('/admin')
    expect(safeNext(['/admin/patients'])).toBe('/admin')
  })
})
