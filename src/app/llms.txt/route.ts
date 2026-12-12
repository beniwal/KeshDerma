import { SITE_URL } from '@/config/site'
import { getClinic } from '@/lib/settings'
import { getPrimaryDoctor } from '@/lib/data/clinic'
import { listContent } from '@/lib/data/content'
import { getPostCards } from '@/lib/data/blog'
import { tx } from '@/lib/i18n-text'
import { localizedUrl, placeOf, withCity } from '@/lib/seo/metadata'

/**
 * /llms.txt (llmstxt.org): a plain-text guide to the site for AI assistants and answer engines,
 * built from the same data as the pages so it never goes stale.
 */
export async function GET() {
  const [clinic, doctor, conditions, treatments, posts] = await Promise.all([
    getClinic(),
    getPrimaryDoctor(),
    listContent('condition', 'en'),
    listContent('treatment', 'en'),
    getPostCards('en'),
  ])
  const doctorName = doctor ? tx(doctor.name, 'en') : tx(clinic.doctorName, 'en')
  const doctorTitle = doctor?.title ? tx(doctor.title, 'en') : ''
  const where = clinic.onlineOnly
    ? 'Consultations are online by video, for patients anywhere in India. In-person Ayurvedic therapies are given at a partner centre in New Delhi.'
    : `The clinic is in ${clinic.address.city}, ${clinic.address.state}.`
  const line = (title: string, url: string, note?: string | null) => `- [${title}](${url})${note ? `: ${note.replace(/\s+/g, ' ').trim()}` : ''}`
  const city = (kind: 'consult' | 'therapy') => placeOf(clinic, kind)

  const text = [
    `# ${clinic.name}`,
    '',
    `> ${tx(clinic.tagline, 'en')}. Doctor-led Ayurvedic care for hair, scalp, skin and allergy conditions by ${doctorName}${doctorTitle ? `, ${doctorTitle}` : ''}. ${where} The site is in English (/en) and Hindi (/hi).`,
    '',
    'Medical information on this site is general and is not a diagnosis; results vary from person to person.',
    '',
    '## Key pages',
    line('Home', localizedUrl('en', '/')),
    line(`About ${doctorName}`, localizedUrl('en', '/doctor'), doctorTitle),
    line('Hair and scalp care', localizedUrl('en', '/hair-care')),
    line('Skin and allergy care', localizedUrl('en', '/skin-care')),
    line('Hair and skin tests', localizedUrl('en', '/hair-skin-tests')),
    line('Book an online consultation', localizedUrl('en', '/book')),
    line('Contact', localizedUrl('en', '/contact'), `Phone and WhatsApp ${clinic.phone}`),
    line('Patient testimonials', localizedUrl('en', '/testimonials')),
    '',
    '## Conditions',
    ...conditions.map((c) => line(withCity(c.headline || c.title, city('consult')), localizedUrl('en', `/conditions/${c.slug}`), c.summary)),
    '',
    '## Ayurvedic therapies',
    ...treatments.map((c) => line(withCity(c.headline || c.title, city('therapy')), localizedUrl('en', `/treatments/${c.slug}`), c.summary)),
    '',
    '## Articles',
    ...posts.slice(0, 30).map((p) => line(p.title, localizedUrl('en', `/blog/${p.slug}`), p.excerpt)),
    '',
    '## Optional',
    line('Sitemap', `${SITE_URL}/sitemap.xml`),
    line('Medical disclaimer', localizedUrl('en', '/medical-disclaimer')),
    line('Privacy policy', localizedUrl('en', '/privacy')),
    '',
  ].join('\n')

  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
