'use client'
import { useActionState, useState } from 'react'
import { Field, FormNotice, Input, Select, Textarea } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'
import { slugify } from '@/lib/blog/content'
import { saveCategory } from '../actions'
import type { AdminCategory } from '../data'

/** Create or edit a category: bilingual name and description, sub-brand colour and order. */
export function CategoryForm({ category, nextSort }: { category?: AdminCategory; nextSort?: number }) {
  const [state, action] = useActionState(saveCategory, initialActionState)
  const e = state.fieldErrors ?? {}
  const p = category?.id ?? 'new'
  // Controlled fields keep what was typed when a save fails.
  const [v, setV] = useState({
    slug: category?.slug ?? '',
    name_en: category?.name.en ?? '',
    name_hi: category?.name.hi ?? '',
    description_en: category?.description?.en ?? '',
    description_hi: category?.description?.hi ?? '',
    brand: category?.brand ?? 'both',
    sort: String(category?.sort ?? nextSort ?? 0),
  })
  const [autoSlug, setAutoSlug] = useState(!category)
  const set = (k: keyof typeof v) => (ev: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: ev.target.value }))

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={category?.id ?? ''} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name (English)" name={`name_en-${p}`} required error={e.name_en}>
          <Input
            id={`name_en-${p}`}
            name="name_en"
            value={v.name_en}
            onChange={(ev) => {
              const name = ev.target.value
              setV((cur) => ({ ...cur, name_en: name, slug: autoSlug ? slugify(name) : cur.slug }))
            }}
            maxLength={60}
          />
        </Field>
        <Field label="Name (Hindi)" name={`name_hi-${p}`} error={e.name_hi}>
          <Input id={`name_hi-${p}`} name="name_hi" value={v.name_hi} onChange={set('name_hi')} maxLength={60} lang="hi" />
        </Field>
        <Field label="Description (English)" name={`description_en-${p}`} error={e.description_en} hint="Shown under the category title on the website.">
          <Textarea id={`description_en-${p}`} name="description_en" rows={2} value={v.description_en} onChange={set('description_en')} maxLength={300} />
        </Field>
        <Field label="Description (Hindi)" name={`description_hi-${p}`} error={e.description_hi}>
          <Textarea id={`description_hi-${p}`} name="description_hi" rows={2} value={v.description_hi} onChange={set('description_hi')} maxLength={300} lang="hi" />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Slug" name={`slug-${p}`} required error={e.slug} hint="Address: /blog/category/slug">
          <Input
            id={`slug-${p}`}
            name="slug"
            value={v.slug}
            onChange={(ev) => {
              setAutoSlug(false)
              setV((cur) => ({ ...cur, slug: ev.target.value.toLowerCase() }))
            }}
            maxLength={60}
          />
        </Field>
        <Field label="Colour" name={`brand-${p}`} hint="Green for hair, gold for skin.">
          <Select id={`brand-${p}`} name="brand" value={v.brand} onChange={set('brand')}>
            <option value="kesh">Kesh · hair (green)</option>
            <option value="derma">Derma · skin (gold)</option>
            <option value="both">Both / general</option>
          </Select>
        </Field>
        <Field label="Order" name={`sort-${p}`} error={e.sort}>
          <Input id={`sort-${p}`} name="sort" type="number" min={0} max={999} value={v.sort} onChange={set('sort')} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{category ? 'Save category' : 'Add category'}</SubmitButton>
        <FormNotice state={state} />
      </div>
    </form>
  )
}
