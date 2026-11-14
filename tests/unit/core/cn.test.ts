import { describe, expect, it } from 'vitest'
import { cn } from '@/components/ui/cn'

describe('cn', () => {
  it('keeps the last class of a conflicting group', () => {
    expect(cn('h-11 w-full px-3', 'h-9 w-36')).toBe('px-3 h-9 w-36')
    expect(cn('inline-flex h-9', 'hidden sm:inline-flex')).toBe('h-9 hidden sm:inline-flex')
    expect(cn('text-sm', 'text-[0.95rem]')).toBe('text-[0.95rem]')
  })
  it('does not merge different variants or unrelated groups', () => {
    expect(cn('px-4 md:px-8', 'text-green-800', false, null)).toBe('px-4 md:px-8 text-green-800')
    expect(cn('text-sm text-muted')).toBe('text-sm text-muted')
  })
  it('resolves text, background and border colour conflicts', () => {
    expect(cn('bg-white text-ink border-line', 'bg-green-700 text-white border-green-700')).toBe('bg-green-700 text-white border-green-700')
    expect(cn('bg-white/95', 'hover:bg-cream', 'bg-[#fff]')).toBe('hover:bg-cream bg-[#fff]')
    expect(cn('border border-line-strong', 'border-danger/25')).toBe('border border-danger/25')
  })
  it('keeps colour apart from size, alignment, layout and gradients', () => {
    expect(cn('text-sm text-center text-muted', 'text-gold-700')).toBe('text-sm text-center text-gold-700')
    expect(cn('bg-cover bg-center bg-ivory', 'bg-gradient-to-r')).toBe('bg-cover bg-center bg-ivory bg-gradient-to-r')
    expect(cn('border-t border-2 border-dashed border-line')).toBe('border-t border-2 border-dashed border-line')
  })
  it('lets a later grid column count override an earlier one', () => {
    expect(cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3', 'lg:grid-cols-2')).toBe('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2')
  })
})
