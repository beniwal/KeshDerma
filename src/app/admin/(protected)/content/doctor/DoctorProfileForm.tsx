'use client'
import Image from 'next/image'
import { useActionState, useEffect, useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import type { Locale } from '@/i18n/config'
import { postnominals } from '@/lib/postnominals'
import type { Json, Unit } from '@/lib/site-text/shape'
import { LinesInput, UnitInput } from '@/components/admin/site-text/fields'
import { SubmitButton } from '@/components/admin/client'
import { Card, Checkbox, Field, FormNotice, Input, Textarea } from '@/components/admin/ui'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'

export type DoctorFormValues = {
  name_en: string
  name_hi: string
  title_en: string
  title_hi: string
  bio_en: string
  bio_hi: string
  qualifications: string[]
  registration_no: string
  years_experience: string
  languages: string[]
  photo_url: string
}

type TextValues = Record<Locale, Record<string, Json>>

const TEXT_LABELS: Record<string, { label: string; hint?: string }> = {
  'pages.doctor.position': { label: 'Position', hint: 'Under the title on the Doctor page, e.g. the academic post.' },
  'pages.doctor.teaching': { label: 'Teaching experience', hint: 'After the years of experience, e.g. “7+ years of teaching”.' },
  'pages.doctor.focus': { label: 'Clinical expertise', hint: 'The list beside the biography.' },
  'pages.doctor.focusNote': { label: 'Note under clinical expertise' },
  'pages.doctor.education': { label: 'Education', hint: 'One entry per degree or institution, with where and under whom.' },
  'pages.doctor.research': { label: 'Research and academic work', hint: 'A figure (number) and what it counts.' },
  'pages.doctor.interests': { label: 'Research interests' },
  'pages.doctor.awards': { label: 'Awards and recognition' },
  'pages.doctor.philosophyQuote': { label: 'Philosophy of care: quote' },
  'pages.doctor.philosophy': { label: 'Philosophy of care: paragraphs' },
}

async function uploadPhoto(file: File, alt: string): Promise<{ url: string } | { error: string }> {
  if (file.size > 10 * 1024 * 1024) return { error: 'Photos must be smaller than 10 MB.' }
  const fd = new FormData()
  fd.set('file', file)
  fd.set('album', 'clinic')
  fd.set('alt_en', alt)
  try {
    const res = await fetch('/admin/content/media/upload', { method: 'POST', body: fd })
    const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
    if (!res.ok || !body.url) return { error: body.error ?? 'Upload failed. Please try again.' }
    return { url: body.url }
  } catch {
    return { error: 'Upload failed. Check your connection and try again.' }
  }
}

export function DoctorProfileForm({
  action,
  values,
  languageOptions,
  units,
  textInitial,
  textOriginals,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  values: DoctorFormValues
  languageOptions: string[]
  units: { unit: Unit; itemLabel?: string }[]
  textInitial: TextValues
  textOriginals: TextValues
}) {
  const [state, formAction] = useActionState(action, initialActionState)
  const [qualifications, setQualifications] = useState(values.qualifications)
  const [photo, setPhoto] = useState(values.photo_url)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [text, setText] = useState(textInitial)
  const [dirty, setDirty] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const err = (k: string) => state.fieldErrors?.[k]

  const [seenAt, setSeenAt] = useState(state.at)
  if (state.at !== seenAt) {
    setSeenAt(state.at)
    if (state.ok) setDirty(false)
  }

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function onPhoto(file: File | undefined) {
    if (!file) return
    setPhotoBusy(true)
    setPhotoError(null)
    const res = await uploadPhoto(file, values.name_en)
    setPhotoBusy(false)
    if (photoInput.current) photoInput.current.value = ''
    if ('error' in res) setPhotoError(res.error)
    else {
      setPhoto(res.url)
      setDirty(true)
    }
  }

  const textUnit = (key: string) => units.find((u) => u.unit.key === key)
  const renderText = (key: string) => {
    const u = textUnit(key)
    if (!u) return null
    const meta = TEXT_LABELS[key] ?? { label: key }
    return (
      <div key={key} id={key} className="scroll-mt-24 space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
        <div>
          <h3 className="text-sm font-semibold text-ink">{meta.label}</h3>
          {meta.hint && <p className="mt-0.5 text-xs text-muted">{meta.hint}</p>}
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          {(['en', 'hi'] as const).map((locale) => (
            <UnitInput
              key={locale}
              unit={u.unit}
              value={text[locale][key]}
              original={textOriginals[locale][key]}
              onChange={(v) => {
                setText((t) => ({ ...t, [locale]: { ...t[locale], [key]: v } }))
                setDirty(true)
              }}
              lang={locale}
              label={meta.label}
              itemLabel={u.itemLabel}
              error={err(`${locale}:${key}`)}
            />
          ))}
        </div>
      </div>
    )
  }

  const degrees = postnominals(qualifications.filter((q) => q.trim()))

  return (
    <form action={formAction} onChange={() => setDirty(true)} className="space-y-6">
      <input type="hidden" name="qualifications" value={JSON.stringify(qualifications)} />
      <input type="hidden" name="photo_url" value={photo} />
      <input type="hidden" name="text" value={JSON.stringify(text)} />

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <Card title="Name and title">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Name (English)" name="name_en" error={err('name_en')} required>
              <Input name="name_en" defaultValue={values.name_en} required maxLength={120} />
            </Field>
            <Field label="Name (Hindi)" name="name_hi" error={err('name_hi')}>
              <Input name="name_hi" defaultValue={values.name_hi} lang="hi" maxLength={120} />
            </Field>
            <Field label="Title (English)" name="title_en" error={err('title_en')} hint="Under the name and degrees, e.g. “Ayurvedic Physician · Skin, Hair & Allergy Specialist”.">
              <Input name="title_en" defaultValue={values.title_en} maxLength={200} />
            </Field>
            <Field label="Title (Hindi)" name="title_hi" error={err('title_hi')}>
              <Input name="title_hi" defaultValue={values.title_hi} lang="hi" maxLength={200} />
            </Field>
          </div>
          <div className="mt-5 space-y-2">
            <p className="text-sm font-semibold text-ink">Degrees</p>
            <p className="text-xs text-muted">
              One per line, with the subject in brackets, e.g. “M.D. (Roga Nidana)”. Under the name the website shows them short, without the subject
              {degrees && (
                <>
                  : <span className="font-semibold text-green-900">{degrees}</span>
                </>
              )}
              . The Doctor page lists them in full.
            </p>
            <LinesInput
              value={qualifications}
              onChange={(v) => {
                setQualifications(v)
                setDirty(true)
              }}
              lang="en"
              label="Degrees"
              itemLabel="degree"
            />
            {err('qualifications') && <p className="text-xs text-danger">{err('qualifications')}</p>}
          </div>
        </Card>

        <Card title="Photo">
          <div className="space-y-3">
            {photo ? (
              <div className="relative overflow-hidden rounded-xl border border-line">
                <Image src={photo} alt={values.name_en} width={320} height={400} className="aspect-[4/5] w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhoto('')
                    setDirty(true)
                  }}
                  className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-danger shadow"
                >
                  <X className="size-3.5" aria-hidden /> Remove
                </button>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-line-strong bg-ivory px-4 py-5 text-center text-xs text-muted">No photo: the website shows a placeholder.</p>
            )}
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => photoInput.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700 disabled:opacity-60"
            >
              {photoBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
              {photo ? 'Replace photo' : 'Upload photo'}
            </button>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} aria-label="Doctor photo file" />
            <p className="text-xs text-muted">A portrait (taller than wide) works best. It is also added to the media library.</p>
            {(photoError || err('photo_url')) && <p className="text-xs text-danger">{photoError ?? err('photo_url')}</p>}
          </div>
        </Card>
      </div>

      <Card title="Experience, languages and registration">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Years of clinical experience" name="years_experience" error={err('years_experience')} hint="Shown as “12+ years”.">
            <Input name="years_experience" defaultValue={values.years_experience} inputMode="numeric" className="w-32" />
          </Field>
          <Field label="Registration number" name="registration_no" error={err('registration_no')} hint="Shown on the Doctor page once filled in.">
            <Input name="registration_no" defaultValue={values.registration_no} maxLength={60} />
          </Field>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium text-ink">Consults in</legend>
            {languageOptions.map((l) => (
              <Checkbox key={l} name="languages" value={l} label={l} defaultChecked={values.languages.includes(l)} />
            ))}
          </fieldset>
        </div>
      </Card>

      <Card title="Biography">
        <p className="mb-4 text-xs text-muted">On the home page and under “About the doctor”. Leave an empty line between paragraphs.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="English" name="bio_en" error={err('bio_en')}>
            <Textarea name="bio_en" defaultValue={values.bio_en} rows={14} />
          </Field>
          <Field label="Hindi" name="bio_hi" error={err('bio_hi')}>
            <Textarea name="bio_hi" defaultValue={values.bio_hi} rows={14} lang="hi" />
          </Field>
        </div>
      </Card>

      <Card title="Doctor page details">
        <div className="space-y-6">{['pages.doctor.position', 'pages.doctor.teaching', 'pages.doctor.focus', 'pages.doctor.focusNote'].map(renderText)}</div>
      </Card>

      <Card title="Education, research and awards">
        <div className="space-y-6">{['pages.doctor.education', 'pages.doctor.research', 'pages.doctor.interests', 'pages.doctor.awards'].map(renderText)}</div>
      </Card>

      <Card title="Philosophy of care">
        <div className="space-y-6">{['pages.doctor.philosophyQuote', 'pages.doctor.philosophy'].map(renderText)}</div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-4 border-t border-line bg-ivory/95 px-1 py-3 backdrop-blur">
        <SubmitButton>Save doctor profile</SubmitButton>
        {dirty && <span className="text-sm text-gold-800">Unsaved changes</span>}
        <div className="min-w-60 flex-1">
          <FormNotice state={state} />
        </div>
      </div>
    </form>
  )
}

