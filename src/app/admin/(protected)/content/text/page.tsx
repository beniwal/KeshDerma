import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, UserRound } from 'lucide-react'
import { requireRole } from '@/lib/auth/staff'
import { TEXT_GROUPS, TEXT_SECTIONS } from '@/lib/site-text/catalog'
import { Card, Chip, EmptyState, PageHeader, SearchBox } from '@/components/admin/ui'
import { editedCounts, searchText } from './data'

export const metadata: Metadata = { title: 'Website text' }
export const instant = false

export default async function WebsiteTextIndex({ searchParams }: PageProps<'/admin/content/text'>) {
  await requireRole('content')
  const sp = await searchParams
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : ''
  const [counts, hits] = await Promise.all([editedCounts(), q.length >= 2 ? searchText(TEXT_SECTIONS, q) : []])

  return (
    <>
      <PageHeader
        title="Website text"
        description="Every heading, paragraph, button and message on the website, in English and Hindi. Changes show on the website as soon as you save; “Original” puts back the text the site shipped with."
      />
      <div className="mb-6 max-w-xl">
        <SearchBox defaultValue={q} placeholder="Find text, e.g. “video consultation”" />
      </div>

      {q.length >= 2 ? (
        hits.length === 0 ? (
          <EmptyState title="No text matches your search" description="Try a shorter phrase, or search in the other language." />
        ) : (
          <Card padded={false}>
            <ul className="divide-y divide-line">
              {hits.map((h) => (
                <li key={h.unit.key}>
                  <Link href={`/admin/content/text/${h.section.group}/${h.section.name}#${h.unit.key}`} className="flex items-start gap-4 px-5 py-3.5 hover:bg-ivory">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {h.section.label} <span className="font-normal text-muted">· {h.label}</span>
                      </p>
                      <p className="mt-0.5 truncate text-sm text-muted">{h.snippet}</p>
                    </div>
                    <ChevronRight className="mt-1 size-4 shrink-0 text-subtle" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )
      ) : (
        <div className="space-y-6">
          <Link href="/admin/content/doctor" className="flex items-center gap-4 rounded-[var(--radius-card)] border border-green-200 bg-green-50 px-5 py-4 hover:border-green-700">
            <UserRound className="size-5 text-green-800" aria-hidden />
            <span className="flex-1">
              <span className="block text-sm font-semibold text-green-950">Doctor profile</span>
              <span className="block text-xs text-green-900/80">Name, degrees, title, photo, biography, education, research and awards are edited on their own page.</span>
            </span>
            <ChevronRight className="size-4 text-green-800" aria-hidden />
          </Link>
          {TEXT_GROUPS.map((group) => {
            const sections = TEXT_SECTIONS.filter((s) => s.group === group.id)
            return (
              <Card key={group.id} title={group.label} padded={false}>
                <p className="px-5 pt-1 pb-3 text-xs text-muted">{group.description}</p>
                <ul className="divide-y divide-line border-t border-line">
                  {sections.map((s) => {
                    const edited = counts.get(s.id) ?? 0
                    return (
                      <li key={s.id}>
                        <Link href={`/admin/content/text/${s.group}/${s.name}`} className="flex items-center gap-3 px-5 py-3 hover:bg-ivory">
                          <span className="flex-1 text-sm font-medium text-ink">{s.label}</span>
                          {edited > 0 && <Chip tone="gold">{edited} edited</Chip>}
                          <span className="text-xs text-muted tabular-nums">{s.units.length} items</span>
                          <ChevronRight className="size-4 text-subtle" aria-hidden />
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })}
        </div>
      )}
    </>
  )
}
