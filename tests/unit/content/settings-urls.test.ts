/** Links staff type into settings (map, reviews, social) are shown on public pages: web URLs only. */
import { describe, expect, it } from 'vitest'
import { clinicSettingsSchema } from '@/lib/settings-schema'

const field = clinicSettingsSchema.shape.mapUrl
const social = clinicSettingsSchema.shape.social

describe('settings links', () => {
  it('accept http and https links', () => {
    expect(field.safeParse('https://maps.google.com/?q=KeshDerma').success).toBe(true)
    expect(field.safeParse('http://example.com').success).toBe(true)
    expect(social.safeParse({ instagram: 'https://instagram.com/x', facebook: '', youtube: '' }).success).toBe(true)
  })

  it('refuse script, data and other schemes', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', 'ftp://example.com']) {
      expect(field.safeParse(bad).success, bad).toBe(false)
      expect(social.safeParse({ instagram: bad, facebook: '', youtube: '' }).success, bad).toBe(false)
    }
  })
})
