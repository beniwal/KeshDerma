import 'server-only'
import { humanize, type Unit } from './shape'
import { SITE_TEXT_UNITS } from './store'

/**
 * How the website text is grouped in admin: one group per message file, one section per top-level
 * key in it (e.g. home → hero). Labels say where the text appears.
 */

export const DOCTOR_TEXT_KEYS = [
  'pages.doctor.position',
  'pages.doctor.teaching',
  'pages.doctor.focus',
  'pages.doctor.focusNote',
  'pages.doctor.education',
  'pages.doctor.research',
  'pages.doctor.interests',
  'pages.doctor.awards',
  'pages.doctor.philosophyQuote',
  'pages.doctor.philosophy',
] as const

export type DoctorTextKey = (typeof DOCTOR_TEXT_KEYS)[number]

export const TEXT_GROUPS = [
  { id: 'home', label: 'Home page', description: 'The sections of the home page, top to bottom.' },
  { id: 'pages', label: 'Pages', description: 'About, Doctor, Hair, Skin, Tests, Gallery, Contact and the policy pages.' },
  { id: 'common', label: 'Header, footer and shared text', description: 'Menu, buttons, footer, form labels and messages used on every page.' },
  { id: 'content', label: 'Condition and treatment pages', description: 'The words around the condition and treatment pages. The pages themselves are edited under Pages in the menu.' },
  { id: 'blog', label: 'Blog', description: 'Blog listing, search and the parts around each article.' },
  { id: 'feedback', label: 'Reviews, results and feedback', description: 'Testimonials, Google reviews, before/after results and the feedback form.' },
  { id: 'booking', label: 'Booking', description: 'The booking steps, confirmation, manage-appointment page, errors and booking emails.' },
  { id: 'payments', label: 'Payments and receipts', description: 'Checkout, the payment page, payment method names and payment emails.' },
] as const

export type TextGroupId = (typeof TEXT_GROUPS)[number]['id']

const SECTION_LABELS: Record<string, string> = {
  'home.meta': 'Search engine title and description',
  'home.hero': 'Top banner',
  'home.pillars': 'Hair and skin lines',
  'home.conditions': 'Conditions we treat',
  'home.services': 'Ways to consult',
  'home.doctor': 'Meet your doctor',
  'home.results': 'Results and stories',
  'home.faq': 'Frequently asked questions',
  'home.visit': 'Online consultation and contact',
  'pages.shared': 'Shared across pages',
  'pages.enquiry': 'Enquiry form',
  'pages.about': 'About page',
  'pages.doctor': 'Doctor page (headings)',
  'pages.hair': 'Hair care page',
  'pages.skin': 'Skin care page',
  'pages.tests': 'Hair and skin tests page',
  'pages.gallery': 'Gallery page',
  'pages.contact': 'Contact page',
  'pages.legal': 'Policy pages (shared)',
  'pages.privacy': 'Privacy policy',
  'pages.terms': 'Terms of use',
  'pages.refunds': 'Refund policy',
  'pages.disclaimer': 'Medical disclaimer',
  'pages.accountDeletion': 'Account deletion page',
  'common.a11y': 'Screen reader labels',
  'common.cta': 'Buttons',
  'common.nav': 'Menu',
  'common.states': 'Loading and empty states',
  'blog.latest': 'Latest articles section',
  'blog.list': 'Blog listing',
  'blog.post': 'Article page',
  'blog.cta': 'Call to action under articles',
  'booking.notify': 'Booking emails',
  'payments.notify': 'Payment emails',
  'payments.payPage': 'Payment page',
  'feedback.resultsPage': 'Results page',
  'feedback.testimonialsPage': 'Testimonials page',
  'feedback.form': 'Feedback form',
}

export type TextSection = { id: string; group: TextGroupId; name: string; label: string; units: Unit[] }

function build(): TextSection[] {
  const doctorKeys = new Set<string>(DOCTOR_TEXT_KEYS)
  const sections = new Map<string, TextSection>()
  for (const unit of SITE_TEXT_UNITS.values()) {
    if (doctorKeys.has(unit.key)) continue
    const [group, name] = unit.key.split('.')
    const id = `${group}.${name}`
    let section = sections.get(id)
    if (!section) {
      section = { id, group: group as TextGroupId, name, label: SECTION_LABELS[id] ?? humanize(name), units: [] }
      sections.set(id, section)
    }
    section.units.push(unit)
  }
  return [...sections.values()]
}

export const TEXT_SECTIONS: readonly TextSection[] = build()

export function findSection(group: string, name: string): TextSection | undefined {
  return TEXT_SECTIONS.find((s) => s.group === group && s.name === name)
}

/** A unit's label inside its section: "hero.badges" in section "home.hero" → "Badges". */
export function unitLabel(unit: Unit, sectionId: string): string {
  const rest = unit.key.slice(sectionId.length + 1)
  return rest ? humanize(rest) : humanize(sectionId.split('.')[1])
}
