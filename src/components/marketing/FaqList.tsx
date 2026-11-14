import { Plus } from 'lucide-react'
import { JsonLd, faqLd } from '@/lib/seo/jsonld'
import { cn } from '@/components/ui/cn'

export type Faq = { q: string; a: string }

/**
 * Accessible accordion built on <details>/<summary> (keyboard and screen-reader friendly with
 * no JavaScript), plus FAQPage JSON-LD. Render one FaqList with JSON-LD per page.
 */
export function FaqList({ items, ld = true, className }: { items: Faq[]; ld?: boolean; className?: string }) {
  if (!items.length) return null
  const data = ld ? faqLd(items) : null
  return (
    <>
      <div className={cn('divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper', className)}>
        {items.map((f, i) => (
          <details key={i} name="kd-faq" className="group">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-5 px-5 py-5 text-left transition-colors hover:bg-ivory/70 md:px-7 [&::-webkit-details-marker]:hidden">
              <span className="text-[1.02rem] leading-snug font-semibold text-ink md:text-[1.08rem]">{f.q}</span>
              <span
                aria-hidden
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border border-line text-green-800 transition-[transform,background-color] duration-200 group-open:rotate-45 group-open:border-green-700 group-open:bg-green-700 group-open:text-white"
              >
                <Plus className="size-4" />
              </span>
            </summary>
            <div className="px-5 pr-14 pb-6 md:px-7 md:pr-20">
              <p className="leading-relaxed text-muted">{f.a}</p>
            </div>
          </details>
        ))}
      </div>
      {data && <JsonLd data={data} />}
    </>
  )
}
