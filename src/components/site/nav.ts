import type { Dictionary } from '@/i18n/dictionaries'

export type NavItem = { key: string; path: string; label: string; brand?: 'kesh' | 'derma' }

/** Primary navigation (desktop header). Paths are without the locale prefix. */
export function primaryNav(t: Dictionary['common']['nav']): NavItem[] {
  return [
    { key: 'hair', path: '/hair-care', label: t.hairCare, brand: 'kesh' },
    { key: 'skin', path: '/skin-care', label: t.skinCare, brand: 'derma' },
    { key: 'conditions', path: '/conditions', label: t.conditions },
    { key: 'results', path: '/results', label: t.results },
    { key: 'blog', path: '/blog', label: t.blog },
    { key: 'about', path: '/about', label: t.about },
    { key: 'contact', path: '/contact', label: t.contact },
  ]
}

/** Full navigation (mobile menu and footer). */
export function fullNav(t: Dictionary['common']['nav']): NavItem[] {
  return [
    { key: 'home', path: '/', label: t.home },
    { key: 'hair', path: '/hair-care', label: t.hairCare, brand: 'kesh' },
    { key: 'skin', path: '/skin-care', label: t.skinCare, brand: 'derma' },
    { key: 'conditions', path: '/conditions', label: t.conditions },
    { key: 'treatments', path: '/treatments', label: t.treatments },
    { key: 'tests', path: '/hair-skin-tests', label: t.tests },
    { key: 'results', path: '/results', label: t.results },
    { key: 'testimonials', path: '/testimonials', label: t.testimonials },
    { key: 'blog', path: '/blog', label: t.blog },
    { key: 'doctor', path: '/doctor', label: t.doctor },
    { key: 'about', path: '/about', label: t.about },
    { key: 'gallery', path: '/gallery', label: t.gallery },
    { key: 'contact', path: '/contact', label: t.contact },
  ]
}
