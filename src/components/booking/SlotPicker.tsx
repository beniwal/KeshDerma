import Link from 'next/link'
import { Sunrise, Sun, Moon } from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { localeLabels, type Locale } from '@/i18n/config'
import { format, plural } from '@/i18n/translate'
import { formatHHMM, formatISODate } from '@/lib/format'
import { addDays } from '@/lib/time'
import { groupSlots, visibleSlots, type DayAvailability, type DayPart } from '@/lib/booking/slots'
import type { DateChip } from './DateStrip'

type TimeDict = {
  parts: Record<DayPart, string>
  closed: Record<string, string>
  today: string
  tomorrow: string
  taken: string
  available: string
  pick: string
}

/** Date chips for the strip from engine output. */
export function dateChips(
  days: DayAvailability[],
  opts: { locale: Locale; today: string; selected: string | null; hrefFor: (date: string) => string; t: TimeDict },
): DateChip[] {
  const intl = localeLabels[opts.locale].intl
  const wk = new Intl.DateTimeFormat(intl, { weekday: 'short', timeZone: 'UTC' })
  const mo = new Intl.DateTimeFormat(intl, { month: 'short', timeZone: 'UTC' })
  const tomorrow = addDays(opts.today, 1)
  return days
    .filter((d) => d.closed !== 'past' || d.date === opts.today)
    .filter((d) => d.closed !== 'beyond_horizon')
    .map((d) => {
      const at = new Date(`${d.date}T00:00:00Z`)
      const bookable = d.availableCount > 0
      const top = d.date === opts.today ? opts.t.today : d.date === tomorrow ? opts.t.tomorrow : wk.format(at)
      const badge = bookable ? undefined : opts.t.closed[d.closed ?? 'full']
      return {
        date: d.date,
        top,
        day: String(at.getUTCDate()),
        month: mo.format(at),
        href: bookable ? opts.hrefFor(d.date) : null,
        selected: d.date === opts.selected,
        badge,
        ariaLabel: `${formatISODate(d.date, 'weekdayDate', opts.locale)}${badge ? ` · ${badge}` : ` · ${plural(opts.t.available, d.availableCount)}`}`,
      }
    })
}

const partIcon: Record<DayPart, typeof Sun> = { morning: Sunrise, afternoon: Sun, evening: Moon }

/** Slot chips grouped Morning / Afternoon / Evening. Each available chip is a link (no JS needed). */
export function SlotGroups({
  day,
  locale,
  t,
  hrefFor,
  selectedStart,
}: {
  day: DayAvailability
  locale: Locale
  t: TimeDict
  hrefFor: (label: string, start: string) => string
  selectedStart?: string | null
}) {
  const groups = groupSlots(visibleSlots(day.slots))
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const Icon = partIcon[g.part]
        const open = g.slots.filter((s) => s.available).length
        return (
          <section key={g.part} aria-label={t.parts[g.part]}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Icon className="size-4 text-gold-600" aria-hidden />
              {t.parts[g.part]}
              <span className="font-normal text-muted">· {plural(t.available, open)}</span>
            </h3>
            <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
              {g.slots.map((s) => {
                const label = formatHHMM(s.label, locale)
                const selected = selectedStart != null && Date.parse(selectedStart) === Date.parse(s.start)
                return (
                  <li key={s.start}>
                    {s.available ? (
                      <Link
                        href={hrefFor(s.label, s.start)}
                        aria-label={format(t.pick, { time: label })}
                        aria-current={selected ? 'true' : undefined}
                        className={cn(
                          'flex h-12 items-center justify-center rounded-full border text-[0.95rem] font-semibold tabular-nums transition-colors',
                          selected
                            ? 'border-green-800 bg-green-800 text-white shadow-soft'
                            : 'border-line-strong bg-white text-green-900 hover:border-green-700 hover:bg-green-50',
                        )}
                      >
                        {label}
                      </Link>
                    ) : (
                      <span
                        aria-disabled="true"
                        title={t.taken}
                        className="flex h-12 items-center justify-center rounded-full border border-dashed border-line text-[0.9rem] text-subtle tabular-nums line-through decoration-line-strong"
                      >
                        {label}
                        <span className="sr-only"> · {t.taken}</span>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/** First bookable date on or after `from`, if any. */
export function firstOpenDate(days: DayAvailability[], from?: string | null): string | null {
  return days.find((d) => d.availableCount > 0 && (!from || d.date >= from))?.date ?? null
}

