import type { Locale } from '@/i18n/config'
import type { ClinicSettings } from '@/lib/settings-schema'
import { tx } from '@/lib/i18n-text'
import { formatHHMM } from '@/lib/format'

/** Group sessions that share the same days ("Mon–Sat 10–1:30, 5–8") into one row. */
export function groupHours(hours: ClinicSettings['hours'], locale: Locale): { days: string; times: string[] }[] {
  const rows: { key: string; days: string; times: string[] }[] = []
  for (const h of hours) {
    const key = h.days.en.trim().toLowerCase()
    let row = rows.find((r) => r.key === key)
    if (!row) {
      row = { key, days: tx(h.days, locale), times: [] }
      rows.push(row)
    }
    if (h.open && h.close) row.times.push(`${formatHHMM(h.open, locale)} – ${formatHHMM(h.close, locale)}`)
  }
  return rows.map(({ days, times }) => ({ days, times }))
}
