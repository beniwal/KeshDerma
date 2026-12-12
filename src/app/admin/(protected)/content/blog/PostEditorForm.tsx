'use client'
import { useActionState, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import type { JSONContent } from '@tiptap/react'
import { ExternalLink, ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Card, Checkbox, Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { cn } from '@/components/ui/cn'
import { initialActionState } from '@/lib/admin/action-state'
import { slugify } from '@/lib/blog/content'
import { parseTags, SEO_DESCRIPTION_MAX, SEO_TITLE_MAX } from '@/lib/blog/publishing'
import { savePost } from './actions'
import { RichTextEditor } from './RichTextEditor'
import { uploadBlogImage } from './upload-client'
import type { AdminCategory, DoctorOption, EditorPost, TopicOption } from './data'

type Props = {
  post: EditorPost
  categories: AdminCategory[]
  doctors: DoctorOption[]
  topics: TopicOption[]
  siteUrl: string
  city: string
}

function Counter({ value, max }: { value: string; max: number }) {
  const n = value.length
  return (
    <span className={cn('tabular-nums', n > max ? 'font-semibold text-danger' : n > max * 0.9 ? 'text-gold-700' : 'text-subtle')}>
      {n}/{max}
    </span>
  )
}

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', hint: 'Only visible in the admin.' },
  { value: 'scheduled', label: 'Scheduled', hint: 'Goes live automatically at the time below.' },
  { value: 'published', label: 'Published', hint: 'Live on the website now.' },
  { value: 'archived', label: 'Archived', hint: 'Hidden from the website, kept for reference.' },
] as const

export function PostEditorForm({ post, categories, doctors, topics, siteUrl, city }: Props) {
  const [state, action] = useActionState(savePost, initialActionState)
  const errors = state.fieldErrors ?? {}

  const [title, setTitle] = useState(post.title)
  const [slug, setSlug] = useState(post.slug)
  const [autoSlug, setAutoSlug] = useState(!post.id)
  const [locale, setLocale] = useState(post.locale)
  const [excerpt, setExcerpt] = useState(post.excerpt)
  const [content, setContent] = useState<JSONContent | null>(post.content as JSONContent | null)
  const [cover, setCover] = useState(post.coverImage)
  const [coverAlt, setCoverAlt] = useState(post.coverAlt)
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverError, setCoverError] = useState<string | null>(null)
  const [cats, setCats] = useState<string[]>(post.categoryIds)
  const [tags, setTags] = useState(post.tags.join(', '))
  const [authorId, setAuthorId] = useState(post.authorId)
  const [reviewedBy, setReviewedBy] = useState(post.reviewedBy)
  const [reviewedAt, setReviewedAt] = useState(post.reviewedAt)
  const [faqs, setFaqs] = useState(post.faqs.length ? post.faqs : [])
  const [seoTitle, setSeoTitle] = useState(post.seoTitle)
  const [seoDescription, setSeoDescription] = useState(post.seoDescription)
  const [status, setStatus] = useState(post.status)
  const [publishedAt, setPublishedAt] = useState(post.publishedAtLocal)
  const coverInput = useRef<HTMLInputElement>(null)

  const tagList = useMemo(() => parseTags(tags), [tags])
  const host = siteUrl.replace(/^https?:\/\//, '')
  const previewTitle = (seoTitle || title || 'Post title').replaceAll('{city}', city)
  const previewDescription = (seoDescription || excerpt || 'The excerpt or meta description appears here.').replaceAll('{city}', city)

  function onTitle(v: string) {
    setTitle(v)
    if (autoSlug) {
      const s = slugify(v)
      if (s) setSlug(s)
    }
  }

  async function onCover(file: File | undefined) {
    if (!file) return
    setCoverError(null)
    setCoverBusy(true)
    const res = await uploadBlogImage(file, 'cover', coverAlt)
    setCoverBusy(false)
    if (coverInput.current) coverInput.current.value = ''
    if ('error' in res) setCoverError(res.error)
    else setCover(res.url)
  }

  function addTag(slugToAdd: string) {
    if (tagList.includes(slugToAdd)) return
    setTags([...tagList, slugToAdd].join(', '))
  }

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]" noValidate>
      <input type="hidden" name="id" value={post.id ?? ''} />
      <input type="hidden" name="content" value={content ? JSON.stringify(content) : ''} />
      <input type="hidden" name="faqs" value={JSON.stringify(faqs)} />
      <input type="hidden" name="cover_image" value={cover} />

      <div className="min-w-0 space-y-6">
        <Card title="Article">
          <div className="space-y-5">
            <Field label="Title" name="title" required error={errors.title}>
              <Input name="title" value={title} onChange={(e) => onTitle(e.target.value)} maxLength={200} invalid={Boolean(errors.title)} lang={locale} className="text-lg font-semibold" />
            </Field>
            <Field
              label="Address (slug)"
              name="slug"
              required
              error={errors.slug}
              hint={post.translationGroup && post.id ? 'Translations share this address; changing it renames both language versions.' : 'Created from the title. Lowercase letters, numbers and hyphens.'}
            >
              <div className="flex items-stretch overflow-hidden rounded-xl border border-line-strong focus-within:border-green-700 focus-within:ring-2 focus-within:ring-green-700/15">
                <span className="hidden items-center bg-cream px-3 text-sm whitespace-nowrap text-muted sm:flex">/{locale}/blog/</span>
                <input
                  id="slug"
                  name="slug"
                  value={slug}
                  onChange={(e) => {
                    setAutoSlug(false)
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))
                  }}
                  aria-invalid={Boolean(errors.slug) || undefined}
                  className="h-11 min-w-0 flex-1 bg-white px-3 text-[0.95rem] focus:outline-none"
                  maxLength={120}
                />
              </div>
            </Field>
            <Field label="Excerpt" name="excerpt" error={errors.excerpt} hint={<>Shown on cards and under the title. Leave empty to use the first lines of the article. <Counter value={excerpt} max={180} /></>}>
              <Textarea name="excerpt" rows={3} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} maxLength={300} lang={locale} />
            </Field>
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink">Article body</p>
              <RichTextEditor initial={post.content as JSONContent | null} onChange={setContent} invalid={Boolean(errors.content)} />
              {errors.content ? (
                <p className="mt-1.5 text-xs text-danger">{errors.content}</p>
              ) : (
                <p className="mt-1.5 text-xs text-muted">Use H2 for main sections (they form the table of contents) and the callout box for “When to see a doctor”. Avoid cure claims; the disclaimer is added automatically.</p>
              )}
            </div>
          </div>
        </Card>

        <Card
          title="Frequently asked questions"
          actions={
            <button type="button" onClick={() => setFaqs([...faqs, { q: '', a: '' }])} className="inline-flex items-center gap-1 text-sm font-semibold text-green-800 hover:underline">
              <Plus className="size-4" /> Add question
            </button>
          }
        >
          {faqs.length === 0 ? (
            <p className="text-sm text-muted">Optional. Questions appear as an accordion at the end of the post and as FAQ rich results in Google.</p>
          ) : (
            <ol className="space-y-4">
              {faqs.map((f, i) => (
                <li key={i} className="rounded-xl border border-line p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold tracking-wide text-muted uppercase">Question {i + 1}</span>
                    <button type="button" onClick={() => setFaqs(faqs.filter((_, j) => j !== i))} className="inline-flex items-center gap-1 text-xs font-semibold text-danger hover:underline">
                      <Trash2 className="size-3.5" /> Remove
                    </button>
                  </div>
                  <div className="space-y-3">
                    <Input aria-label={`Question ${i + 1}`} value={f.q} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} placeholder="Question" maxLength={300} lang={locale} />
                    <Textarea aria-label={`Answer ${i + 1}`} value={f.a} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} placeholder="Answer (plain text)" rows={3} maxLength={3000} lang={locale} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Search & sharing">
          <div className="space-y-5">
            <Field label="SEO title" name="seo_title" error={errors.seo_title} hint={<>Leave empty to use the post title. You can write {'{city}'} for the clinic’s city. <Counter value={seoTitle.replaceAll('{city}', city)} max={SEO_TITLE_MAX} /></>}>
              <Input name="seo_title" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} maxLength={90} lang={locale} />
            </Field>
            <Field label="Meta description" name="seo_description" error={errors.seo_description} hint={<>Leave empty to use the excerpt. <Counter value={seoDescription.replaceAll('{city}', city)} max={SEO_DESCRIPTION_MAX} /></>}>
              <Textarea name="seo_description" rows={3} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} maxLength={220} lang={locale} />
            </Field>
            <Field label="Keywords" name="seo_keywords" error={errors.seo_keywords} hint="Comma-separated search phrases, most important first. Leave empty to use the topics and categories.">
              <Textarea name="seo_keywords" rows={2} defaultValue={post.seoKeywords} maxLength={500} lang={locale} />
            </Field>
            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Google preview</p>
              <div className="rounded-xl border border-line bg-white p-4" style={{ fontFamily: 'Arial, sans-serif' }} aria-label="Search result preview">
                <div className="flex items-center gap-2.5">
                  <Image src="/brand/emblem-128.png" alt="" width={28} height={28} className="size-7 rounded-full ring-1 ring-line" />
                  <div className="min-w-0 leading-tight">
                    <p className="text-[14px] text-[#202124]">KeshDerma Clinic</p>
                    <p className="truncate text-[12px] text-[#4d5156]">
                      {host} › {locale} › blog › {slug || 'post-address'}
                    </p>
                  </div>
                </div>
                <p className="mt-2 truncate text-[20px] leading-snug text-[#1a0dab]">
                  {previewTitle.length > 62 ? `${previewTitle.slice(0, 60)}…` : previewTitle}
                  {previewTitle.length <= SEO_TITLE_MAX + 2 && <span> | KeshDerma Clinic</span>}
                </p>
                <p className="mt-1 line-clamp-2 text-[14px] leading-[1.58] text-[#4d5156]">
                  {previewDescription.length > SEO_DESCRIPTION_MAX ? `${previewDescription.slice(0, SEO_DESCRIPTION_MAX)}…` : previewDescription}
                </p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        <Card title="Publishing">
          <div className="space-y-4">
            <Field label="Language" name="locale" hint={post.id ? 'Use “Create Hindi version” below for a translation.' : undefined}>
              {post.id ? (
                <>
                  <input type="hidden" name="locale" value={locale} />
                  <p className="text-sm font-medium">{locale === 'hi' ? 'Hindi (हिन्दी)' : 'English'}</p>
                </>
              ) : (
                <Select name="locale" value={locale} onChange={(e) => setLocale(e.target.value === 'hi' ? 'hi' : 'en')}>
                  <option value="en">English</option>
                  <option value="hi">Hindi (हिन्दी)</option>
                </Select>
              )}
            </Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">Status</legend>
              <div className="space-y-2">
                {STATUS_OPTIONS.map((o) => (
                  <label key={o.value} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5', status === o.value ? 'border-green-700 bg-green-50/60' : 'border-line')}>
                    <input type="radio" name="status" value={o.value} checked={status === o.value} onChange={() => setStatus(o.value)} className="mt-1 accent-green-700" />
                    <span className="text-sm">
                      <span className="font-semibold">{o.label}</span>
                      <span className="block text-xs text-muted">{o.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Publish date & time (India time)" name="published_at" error={errors.published_at} hint={status === 'published' ? 'Leave empty to use now.' : status === 'scheduled' ? 'Required for scheduled posts.' : undefined}>
              <Input type="datetime-local" name="published_at" value={publishedAt} onChange={(e) => setPublishedAt(e.target.value)} invalid={Boolean(errors.published_at)} />
            </Field>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <SubmitButton>{post.id ? 'Save changes' : 'Create post'}</SubmitButton>
              {post.id && post.status === 'published' && (
                <Link href={`/${post.locale}/blog/${post.slug}`} target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-green-800 hover:underline">
                  View on site <ExternalLink className="size-3.5" />
                </Link>
              )}
            </div>
            <FormNotice state={state} />
          </div>
        </Card>

        <Card title="Cover image">
          <div className="space-y-3">
            {cover ? (
              <div className="relative overflow-hidden rounded-xl border border-line">
                <Image src={cover} alt={coverAlt} width={640} height={400} className="aspect-[16/10] w-full object-cover" />
                <button type="button" onClick={() => setCover('')} className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-danger shadow">
                  <X className="size-3.5" /> Remove
                </button>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-line-strong bg-ivory px-4 py-5 text-center text-xs text-muted">No cover: the site shows a generated brand cover with the category.</p>
            )}
            <button
              type="button"
              disabled={coverBusy}
              onClick={() => coverInput.current?.click()}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700 disabled:opacity-60"
            >
              {coverBusy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
              {cover ? 'Replace image' : 'Upload image'}
            </button>
            <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e) => onCover(e.target.files?.[0])} aria-label="Cover image file" />
            {coverError && <p className="text-xs text-danger">{coverError}</p>}
            <Field label="Alt text" name="cover_alt" hint="Describe the image for screen readers.">
              <Input name="cover_alt" value={coverAlt} onChange={(e) => setCoverAlt(e.target.value)} maxLength={300} />
            </Field>
          </div>
        </Card>

        <Card title="Categories">
          {categories.length === 0 ? (
            <p className="text-sm text-muted">
              No categories yet. <Link href="/admin/content/blog/categories" className="font-semibold text-green-800 underline">Add categories</Link>
            </p>
          ) : (
            <div className="space-y-2.5">
              {categories.map((c) => (
                <Checkbox
                  key={c.id}
                  name="categories"
                  value={c.id}
                  checked={cats.includes(c.id)}
                  onChange={(e) => setCats(e.target.checked ? [...cats, c.id] : cats.filter((x) => x !== c.id))}
                  label={c.name.en}
                  hint={c.brand === 'kesh' ? 'Hair (green)' : c.brand === 'derma' ? 'Skin (gold)' : undefined}
                />
              ))}
              <p className="pt-1 text-xs text-muted">The first hair or skin category sets the post’s colour and booking button.</p>
            </div>
          )}
        </Card>

        <Card title="Tags">
          <Field label="Topic tags" name="tags" hint="Comma separated. Use condition or treatment slugs so the post appears on those pages.">
            <Input name="tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="hair-fall, dandruff" />
          </Field>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {topics
              .filter((t) => !tagList.includes(t.slug))
              .map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => addTag(t.slug)}
                  title={`${t.title} (${t.type})`}
                  className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs text-muted hover:border-green-700 hover:text-green-900"
                >
                  + {t.slug}
                </button>
              ))}
          </div>
        </Card>

        <Card title="Doctor">
          <div className="space-y-4">
            <Field label="Author" name="author_id">
              <Select name="author_id" value={authorId} onChange={(e) => setAuthorId(e.target.value)}>
                <option value="">No author box</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Medically reviewed by" name="reviewed_by">
              <Select name="reviewed_by" value={reviewedBy} onChange={(e) => setReviewedBy(e.target.value)}>
                <option value="">Not reviewed yet</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reviewed on" name="reviewed_at" error={errors.reviewed_at}>
              <Input type="date" name="reviewed_at" value={reviewedAt} onChange={(e) => setReviewedAt(e.target.value)} />
            </Field>
          </div>
        </Card>
      </div>
    </form>
  )
}
