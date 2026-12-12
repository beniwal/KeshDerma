'use client'
import { useActionState, useMemo, useState } from 'react'
import { Card, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'
import type { Brand, ContentBody, PageType } from '@/lib/data/content'
import { ContentIcon } from '@/components/content/icons'
import { cn } from '@/components/ui/cn'
import { CONTENT_ICONS, SLUG_RE } from '@/components/content/schema'
import { savePage } from './actions'
import { ComparisonEditor, FieldShell, PairList, StringList, type ComparisonValue } from './Repeaters'

export type EditorPage = {
  id?: string
  type: PageType
  slug: string
  locale: 'en' | 'hi'
  brand: Brand
  title: string
  headline: string
  summary: string
  icon: string
  hero_image: string
  related_slugs: string[]
  seo_title: string
  seo_description: string
  seo_keywords: string
  sort: number
  body: ContentBody
}

export type RelatedOption = { type: PageType; slug: string; title: string }

type BodyKey = keyof ContentBody
type Kind = 'text' | 'textarea' | 'paragraphs' | 'list' | 'steps' | 'faqs' | 'comparison'
type SectionDef = { key: BodyKey; kind: Kind; label: string; hint?: string; item?: string; add?: string }

/** Which body fields each page type shows on the website, in editing order, with type-specific labels. */
function sectionsFor(type: PageType): SectionDef[] {
  const faqs: SectionDef = { key: 'faqs', kind: 'faqs', label: 'Frequently asked questions', hint: '3–5 honest answers. Shown as an accordion and as FAQ rich results.', item: 'FAQ', add: 'Add question' }
  const overview: SectionDef = { key: 'overview', kind: 'paragraphs', label: 'Overview', hint: 'Intro paragraphs. The first is set larger, as a lead.', item: 'paragraph', add: 'Add paragraph' }
  const duration: SectionDef = { key: 'duration', kind: 'textarea', label: type === 'treatment' ? 'Sessions and duration' : 'How long it takes', hint: 'Realistic timescales. Add “Results vary from person to person.”' }
  if (type === 'condition')
    return [
      { key: 'alternateName', kind: 'text', label: 'Ayurvedic name', hint: 'e.g. Khalitya. Shown in the hero and the Ayurveda section.' },
      overview,
      { key: 'symptoms', kind: 'list', label: 'Common signs', item: 'sign', add: 'Add sign' },
      { key: 'causes', kind: 'list', label: 'Common causes and triggers', item: 'cause', add: 'Add cause' },
      { key: 'redFlags', kind: 'list', label: 'When to see a doctor promptly', hint: 'Red-flag symptoms that need prompt medical attention.', item: 'red flag', add: 'Add red flag' },
      { key: 'ayurvedaView', kind: 'paragraphs', label: 'How Ayurveda understands it', item: 'paragraph', add: 'Add paragraph' },
      { key: 'comparison', kind: 'comparison', label: 'Look-alike comparison' },
      { key: 'approach', kind: 'steps', label: 'Treatment approach', hint: 'Numbered steps of a typical plan.', item: 'step', add: 'Add step' },
      { key: 'lifestyle', kind: 'list', label: 'Diet and lifestyle tips', item: 'tip', add: 'Add tip' },
      duration,
      faqs,
    ]
  if (type === 'treatment')
    return [
      { key: 'alternateName', kind: 'text', label: 'Also known as', hint: 'e.g. “Warm oil-stream therapy”.' },
      overview,
      { key: 'ayurvedaView', kind: 'paragraphs', label: 'In the classical texts', item: 'paragraph', add: 'Add paragraph' },
      { key: 'procedure', kind: 'steps', label: 'What happens in a session', item: 'step', add: 'Add step' },
      { key: 'suitableFor', kind: 'list', label: 'May be suitable for', item: 'item', add: 'Add item' },
      { key: 'notSuitableFor', kind: 'list', label: 'Not suitable for / check first', hint: 'Contraindications: pregnancy, bleeding disorders, acute illness…', item: 'item', add: 'Add item' },
      { key: 'redFlags', kind: 'list', label: 'Tell us straight away if…', hint: 'Warning signs during or after a session.', item: 'warning', add: 'Add warning' },
      { key: 'lifestyle', kind: 'list', label: 'Preparation and aftercare', item: 'tip', add: 'Add tip' },
      duration,
      faqs,
    ]
  return [
    { key: 'alternateName', kind: 'text', label: 'Also known as' },
    overview,
    { key: 'symptoms', kind: 'list', label: 'Signs', item: 'item', add: 'Add item' },
    { key: 'causes', kind: 'list', label: 'Causes', item: 'item', add: 'Add item' },
    { key: 'ayurvedaView', kind: 'paragraphs', label: 'Ayurvedic view', item: 'paragraph', add: 'Add paragraph' },
    { key: 'approach', kind: 'steps', label: 'Approach', item: 'step', add: 'Add step' },
    { key: 'procedure', kind: 'steps', label: 'Procedure', item: 'step', add: 'Add step' },
    { key: 'suitableFor', kind: 'list', label: 'Suitable for', item: 'item', add: 'Add item' },
    { key: 'notSuitableFor', kind: 'list', label: 'Not suitable for', item: 'item', add: 'Add item' },
    { key: 'redFlags', kind: 'list', label: 'Warning signs', item: 'item', add: 'Add item' },
    { key: 'lifestyle', kind: 'list', label: 'Tips', item: 'tip', add: 'Add tip' },
    { key: 'comparison', kind: 'comparison', label: 'Comparison' },
    duration,
    faqs,
  ]
}

const ALL_KEYS: BodyKey[] = ['alternateName', 'overview', 'symptoms', 'causes', 'ayurvedaView', 'approach', 'procedure', 'suitableFor', 'notSuitableFor', 'duration', 'lifestyle', 'redFlags', 'comparison', 'faqs']
const KIND_OF: Record<BodyKey, Kind> = {
  alternateName: 'text',
  overview: 'paragraphs',
  symptoms: 'list',
  causes: 'list',
  ayurvedaView: 'paragraphs',
  approach: 'steps',
  procedure: 'steps',
  suitableFor: 'list',
  notSuitableFor: 'list',
  duration: 'textarea',
  lifestyle: 'list',
  redFlags: 'list',
  comparison: 'comparison',
  faqs: 'faqs',
}

const PATH_PREFIX: Record<PageType, string> = { condition: 'conditions', treatment: 'treatments', service: 'services' }

function slugify(v: string): string {
  return v
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')
}

function hasContent(v: unknown): boolean {
  if (v == null) return false
  if (typeof v === 'string') return v.trim() !== ''
  if (Array.isArray(v)) return v.length > 0
  return true
}

/** "body.faqs.2.a" → { section: "faqs", text: "Row 3: …" } */
function bodyErrors(fieldErrors: Record<string, string> | undefined): Partial<Record<BodyKey, string>> {
  const out: Partial<Record<BodyKey, string>> = {}
  for (const [path, msg] of Object.entries(fieldErrors ?? {})) {
    const parts = path.split('.')
    if (parts[0] !== 'body' || !parts[1]) continue
    const key = parts[1] as BodyKey
    const row = parts.find((p, i) => i >= 2 && /^\d+$/.test(p))
    const text = row !== undefined ? `Row ${Number(row) + 1}: ${msg}` : msg
    out[key] = out[key] ? `${out[key]} · ${text}` : text
  }
  return out
}

function Counter({ value, max }: { value: string; max: number }) {
  const n = value.length
  return <span className={cn('tabular-nums', n > max ? 'text-danger' : 'text-subtle')}>{n}/{max}</span>
}

export function PageEditor({ initial, options, city }: { initial: EditorPage; options: RelatedOption[]; city: string }) {
  const [state, formAction] = useActionState(savePage, initialActionState)
  const creating = !initial.id
  const [v, setV] = useState(initial)
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.slug))
  const set = <K extends keyof EditorPage>(k: K, value: EditorPage[K]) => setV((prev) => ({ ...prev, [k]: value }))
  const setBody = <K extends BodyKey>(k: K, value: ContentBody[K]) => setV((prev) => ({ ...prev, body: { ...prev.body, [k]: value } }))
  const fe = state.fieldErrors ?? {}
  const be = bodyErrors(state.fieldErrors)
  const sections = sectionsFor(v.type)
  const shown = new Set(sections.map((s) => s.key))
  const extra = ALL_KEYS.filter((k) => !shown.has(k) && hasContent(v.body[k]))
  const slugOk = SLUG_RE.test(v.slug)
  const withCityPreview = (s: string) => s.replaceAll('{city}', city)
  const related = useMemo(() => {
    const groups: Record<PageType, RelatedOption[]> = { condition: [], treatment: [], service: [] }
    for (const o of options) if (!(o.slug === v.slug && o.type === v.type)) groups[o.type].push(o)
    return groups
  }, [options, v.slug, v.type])

  const renderSection = (s: SectionDef) => {
    const err = be[s.key]
    switch (s.kind) {
      case 'text':
        return (
          <Field key={s.key} label={s.label} hint={s.hint} name={`body-${s.key}`} error={err}>
            <Input name={`body-${s.key}`} value={(v.body[s.key] as string) ?? ''} onChange={(e) => setBody(s.key, e.target.value as never)} maxLength={120} />
          </Field>
        )
      case 'textarea':
        return (
          <Field key={s.key} label={s.label} hint={s.hint} name={`body-${s.key}`} error={err}>
            <Textarea name={`body-${s.key}`} rows={3} value={(v.body[s.key] as string) ?? ''} onChange={(e) => setBody(s.key, e.target.value as never)} />
          </Field>
        )
      case 'paragraphs':
      case 'list':
        return (
          <StringList
            key={s.key}
            label={s.label}
            hint={s.hint}
            multiline={s.kind === 'paragraphs'}
            value={(v.body[s.key] as string[]) ?? []}
            onChange={(next) => setBody(s.key, next as never)}
            itemLabel={s.item}
            addLabel={s.add}
            error={err}
          />
        )
      case 'steps':
        return (
          <PairList
            key={s.key}
            label={s.label}
            hint={s.hint}
            value={(v.body[s.key] as { title: string; text: string }[]) ?? []}
            onChange={(next) => setBody(s.key, next as never)}
            keys={['title', 'text']}
            labels={['Step title', 'What happens / why']}
            itemLabel={s.item}
            addLabel={s.add}
            max={12}
            error={err}
          />
        )
      case 'faqs':
        return (
          <PairList
            key={s.key}
            label={s.label}
            hint={s.hint}
            value={v.body.faqs ?? []}
            onChange={(next) => setBody('faqs', next)}
            keys={['q', 'a']}
            labels={['Question', 'Answer']}
            itemLabel={s.item}
            addLabel={s.add}
            error={err}
          />
        )
      case 'comparison':
        return <ComparisonEditor key={s.key} value={v.body.comparison as ComparisonValue | undefined} onChange={(next) => setBody('comparison', next)} error={err} />
    }
  }

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="id" value={initial.id ?? ''} />
      <input type="hidden" name="body" value={JSON.stringify(v.body)} />
      <input type="hidden" name="related_slugs" value={v.related_slugs.join(',')} />
      {!creating && (
        <>
          <input type="hidden" name="type" value={v.type} />
          <input type="hidden" name="locale" value={v.locale} />
        </>
      )}

      <Card title="Basics">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Page type" name="type" hint={creating ? undefined : 'Fixed after creation.'} error={fe.type}>
            <Select name={creating ? 'type' : undefined} id="type" value={v.type} disabled={!creating} onChange={(e) => set('type', e.target.value as PageType)}>
              <option value="condition">Condition</option>
              <option value="treatment">Treatment / therapy</option>
              <option value="service">Service</option>
            </Select>
          </Field>
          <Field label="Language" name="locale" hint={creating ? 'Use the same slug as the English page for a Hindi version.' : 'Fixed after creation.'} error={fe.locale}>
            <Select name={creating ? 'locale' : undefined} id="locale" value={v.locale} disabled={!creating} onChange={(e) => set('locale', e.target.value as 'en' | 'hi')}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </Select>
          </Field>
          <Field label="Title" name="title" required error={fe.title} hint="Short name used in cards, menus and breadcrumbs, e.g. “Acne”.">
            <Input
              name="title"
              value={v.title}
              required
              maxLength={120}
              invalid={Boolean(fe.title)}
              onChange={(e) => set('title', e.target.value)}
              onBlur={() => {
                if (creating && !slugTouched && v.locale === 'en' && v.title) set('slug', slugify(v.title))
              }}
            />
          </Field>
          <Field
            label="Slug"
            name="slug"
            required
            error={fe.slug ?? (v.slug && !slugOk ? 'Use lowercase letters, numbers and single hyphens.' : undefined)}
            hint={
              <>
                URL: /{v.locale}/{PATH_PREFIX[v.type]}/<strong>{v.slug || '…'}</strong>
                {!creating && ' · Renaming changes the URL of every language version.'}
              </>
            }
          >
            <Input
              name="slug"
              value={v.slug}
              required
              maxLength={80}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              invalid={Boolean(fe.slug) || (Boolean(v.slug) && !slugOk)}
              onChange={(e) => {
                setSlugTouched(true)
                set('slug', e.target.value.toLowerCase())
              }}
            />
          </Field>
          <Field label="Headline" name="headline" error={fe.headline} hint="The H1. Use {city} for local SEO, e.g. “Acne treatment in {city}”." className="sm:col-span-2">
            <Input name="headline" value={v.headline} maxLength={160} onChange={(e) => set('headline', e.target.value)} />
          </Field>
          <Field label="Summary" name="summary" error={fe.summary} hint="One or two sentences for the hero and for cards." className="sm:col-span-2">
            <Textarea name="summary" rows={3} value={v.summary} maxLength={500} onChange={(e) => set('summary', e.target.value)} />
          </Field>
          <Field label="Care line" name="brand" error={fe.brand} hint="Kesh pages use green accents, Derma pages gold; it also picks the consultation to book.">
            <Select name="brand" value={v.brand} onChange={(e) => set('brand', e.target.value as Brand)}>
              <option value="kesh">Kesh (hair)</option>
              <option value="derma">Derma (skin)</option>
              <option value="both">Both</option>
            </Select>
          </Field>
          <Field label="Icon" name="icon" error={fe.icon}>
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-line bg-cream text-green-800">
                <ContentIcon name={v.icon} className="size-5" strokeWidth={1.6} />
              </span>
              <Select name="icon" value={v.icon} onChange={(e) => set('icon', e.target.value)}>
                <option value="">Default (leaf)</option>
                {CONTENT_ICONS.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
          <Field label="Sort order" name="sort" error={fe.sort} hint="Lower numbers come first in lists.">
            <Input name="sort" type="number" min={0} max={100000} value={String(v.sort)} onChange={(e) => set('sort', Number(e.target.value) || 0)} />
          </Field>
          <Field label="Hero image (optional)" name="hero_image" error={fe.hero_image} hint="Copy the URL from Media. Used for social sharing.">
            <Input name="hero_image" value={v.hero_image} maxLength={500} placeholder="/uploads/…" onChange={(e) => set('hero_image', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="Search engines">
        <div className="min-w-0 space-y-4">
          <Field label={<span className="flex justify-between gap-3">SEO title <Counter value={withCityPreview(v.seo_title)} max={42} /></span>} name="seo_title" error={fe.seo_title} hint="Falls back to the headline. Use {city}. “ | KeshDerma Clinic” is added after it, so aim for 42 characters or fewer.">
            <Input name="seo_title" value={v.seo_title} maxLength={120} onChange={(e) => set('seo_title', e.target.value)} />
          </Field>
          <Field label={<span className="flex justify-between gap-3">SEO description <Counter value={withCityPreview(v.seo_description)} max={160} /></span>} name="seo_description" error={fe.seo_description} hint="Falls back to the summary. Use {city}.">
            <Textarea name="seo_description" rows={3} value={v.seo_description} maxLength={320} onChange={(e) => set('seo_description', e.target.value)} />
          </Field>
          <Field label="Keywords" name="seo_keywords" error={fe.seo_keywords} hint="Comma-separated search phrases, most important first, e.g. “ayurvedic treatment for acne, pimples treatment online”. Leave empty to build them from the page name.">
            <Textarea name="seo_keywords" rows={2} value={v.seo_keywords} maxLength={500} onChange={(e) => set('seo_keywords', e.target.value)} />
          </Field>
          <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-ivory/60 p-4" aria-label="Search result preview">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Preview</p>
            <p className="mt-2 truncate text-[1.05rem] font-medium text-[#1a0dab]">{withCityPreview(v.seo_title || v.headline || v.title) || 'Page title'} | KeshDerma Clinic</p>
            <p className="truncate text-xs text-green-800">
              /{v.locale}/{PATH_PREFIX[v.type]}/{v.slug}
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-muted">{withCityPreview(v.seo_description || v.summary) || 'Description'}</p>
          </div>
        </div>
      </Card>

      <Card title="Related pages" actions={<span className="text-xs text-muted">{v.related_slugs.length} selected</span>}>
        <p className="mb-4 text-sm text-muted">Conditions link to the therapies ticked here and vice versa. Order follows the order you tick them.</p>
        <div className="grid gap-5 md:grid-cols-3">
          {(['condition', 'treatment', 'service'] as const).map((t) =>
            related[t].length ? (
              <FieldShell key={t} label={t === 'condition' ? 'Conditions' : t === 'treatment' ? 'Treatments' : 'Services'}>
                <ul className="space-y-1.5">
                  {related[t].map((o) => {
                    const checked = v.related_slugs.includes(o.slug)
                    return (
                      <li key={`${o.type}-${o.slug}`}>
                        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                          <input
                            type="checkbox"
                            className="size-4 accent-green-700"
                            checked={checked}
                            onChange={() => set('related_slugs', checked ? v.related_slugs.filter((s) => s !== o.slug) : [...v.related_slugs, o.slug])}
                          />
                          <span className={checked ? 'font-medium text-ink' : 'text-ink/80'}>{o.title}</span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </FieldShell>
            ) : null,
          )}
        </div>
      </Card>

      <Card title="Page content">
        <div className="space-y-8">
          {sections.map((s) => (
            <div key={s.key} className="border-b border-line pb-8 last:border-0 last:pb-0">
              {renderSection(s)}
            </div>
          ))}
          {extra.length > 0 && (
            <details className="rounded-xl border border-dashed border-line-strong p-4">
              <summary className="cursor-pointer text-sm font-semibold text-muted">Other fields with content (not shown for this page type)</summary>
              <div className="mt-5 space-y-8">
                {extra.map((k) => (
                  <div key={k}>{renderSection({ key: k, kind: KIND_OF[k], label: k, item: 'item', add: 'Add' })}</div>
                ))}
              </div>
            </details>
          )}
        </div>
      </Card>

      <div className="sticky bottom-[4.5rem] z-20 rounded-2xl border border-line bg-white/95 shadow-lift backdrop-blur lg:bottom-4">
        <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-5">
          <div className="min-w-0 flex-1 text-sm">
            {state.error || state.message ? <FormNotice state={state} /> : <span className="text-muted">{creating ? 'New pages are saved as drafts.' : 'Changes go live as soon as you save a published page.'}</span>}
          </div>
          <SubmitButton pendingLabel="Saving…" className="shrink-0">
            {creating ? 'Create draft' : 'Save changes'}
          </SubmitButton>
        </div>
      </div>
    </form>
  )
}
