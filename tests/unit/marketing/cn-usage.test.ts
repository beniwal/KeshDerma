import { describe, expect, it } from 'vitest'
import { cn } from '@/components/ui/cn'

// Class combinations the marketing components pass through cn(): sizes and colours must coexist,
// and a later colour must win.
describe('cn in marketing components', () => {
  it('keeps arbitrary text sizes next to text colours', () => {
    expect(cn('kd-eyebrow text-[0.78rem]', 'text-green-800')).toBe('kd-eyebrow text-[0.78rem] text-green-800')
    expect(cn('kd-numeral text-3xl', 'text-subtle')).toBe('kd-numeral text-3xl text-subtle')
    expect(cn('mt-0.5 font-display text-[1rem] text-gold-700', 'italic')).toContain('text-[1rem]')
  })

  it('lets a later colour override the variant colour', () => {
    const out = cn('border border-line-strong bg-white text-ink hover:border-green-700', 'h-8 px-3 text-xs text-danger hover:border-danger')
    expect(out).toContain('text-danger')
    expect(out).not.toMatch(/(^| )text-ink( |$)/)
  })
})
