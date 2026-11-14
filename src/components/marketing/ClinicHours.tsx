import type { Locale } from '@/i18n/config'
import type { ClinicSettings } from '@/lib/settings-schema'
import { cn } from '@/components/ui/cn'
import { groupHours } from './hours'

/** Clinic opening hours as a definition list. */
export function ClinicHours({
  hours,
  locale,
  closedLabel,
  tone = 'light',
  className,
}: {
  hours: ClinicSettings['hours']
  locale: Locale
  closedLabel: string
  tone?: 'light' | 'dark'
  className?: string
}) {
  const rows = groupHours(hours, locale)
  return (
    <dl className={cn('divide-y', tone === 'dark' ? 'divide-white/10' : 'divide-line', className)}>
      {rows.map((r) => (
        <div key={r.days} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0">
          <dt className={cn('font-medium', tone === 'dark' ? 'text-white/80' : 'text-ink')}>{r.days}</dt>
          <dd className={cn('text-right tabular-nums', tone === 'dark' ? 'text-white' : 'text-ink/80')}>
            {r.times.length ? (
              r.times.map((tm) => (
                <span key={tm} className="block">
                  {tm}
                </span>
              ))
            ) : (
              <span className={tone === 'dark' ? 'text-gold-400' : 'text-gold-700'}>{closedLabel}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
