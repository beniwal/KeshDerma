import Link from 'next/link'
import { cn } from '@/components/ui/cn'
import { formatHHMM } from '@/lib/format'
import { tx } from '@/lib/i18n-text'
import { hhmmToMinutes, istToUtc, utcToIstParts, weekdayOf } from '@/lib/time'
import type { AdminApptRow } from '@/lib/booking/admin'

export type GridColumn = { key: string; label: string; sub?: string; date: string; doctorId: string; today?: boolean }
type Rule = { doctor_id: string; weekday: number; start_time: string; end_time: string; active: boolean }
type Off = { doctor_id: string | null; starts_at: string; ends_at: string; reason: string | null }

const ROW_MIN = 5
const ROW_H = '0.72rem'

const tone: Record<string, string> = {
  confirmed: 'border-green-700 bg-green-100 text-green-950',
  held: 'border-gold-500 bg-gold-50 text-gold-800 border-dashed',
  completed: 'border-sky-600 bg-sky-50 text-sky-900',
  no_show: 'border-danger bg-danger-50 text-danger',
  cancelled: 'border-line-strong bg-cream text-muted line-through',
  expired: 'border-line-strong bg-cream text-muted line-through',
}

/**
 * Day/week diary as a pure CSS grid (no calendar library): one column per day or doctor,
 * one row per 5 minutes. Working sessions are tinted, time off is hatched.
 */
export function CalendarGrid({ columns, appointments, rules, timeOff }: { columns: GridColumn[]; appointments: AdminApptRow[]; rules: Rule[]; timeOff: Off[] }) {
  const minutes = (iso: string) => utcToIstParts(new Date(iso)).minutes
  const starts = [...rules.map((r) => hhmmToMinutes(r.start_time.slice(0, 5))), ...appointments.map((a) => minutes(a.start_at))]
  const ends = [...rules.map((r) => hhmmToMinutes(r.end_time.slice(0, 5))), ...appointments.map((a) => minutes(a.end_at) || 24 * 60)]
  const gridStart = Math.floor(Math.min(9 * 60, ...starts) / 60) * 60
  const gridEnd = Math.min(24 * 60, Math.ceil(Math.max(21 * 60, ...ends) / 60) * 60)
  const rows = (gridEnd - gridStart) / ROW_MIN
  const rowOf = (m: number) => 2 + Math.max(0, Math.floor((m - gridStart) / ROW_MIN))
  const hours = Array.from({ length: (gridEnd - gridStart) / 60 }, (_, i) => gridStart + i * 60)

  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <div
        className="grid"
        style={{
          minWidth: columns.length > 2 ? `${4 + columns.length * 7.5}rem` : undefined,
          gridTemplateColumns: `3.75rem repeat(${columns.length}, minmax(0, 1fr))`,
          gridTemplateRows: `3rem repeat(${rows}, ${ROW_H})`,
        }}
      >
        <div className="sticky left-0 z-20 border-b border-line bg-white" style={{ gridColumn: 1, gridRow: 1 }} />
        {columns.map((c, i) => (
          <div
            key={c.key}
            className={cn('flex flex-col items-center justify-center border-b border-l border-line px-1 text-center', c.today && 'bg-green-50')}
            style={{ gridColumn: i + 2, gridRow: 1 }}
          >
            <span className={cn('text-xs font-semibold', c.today ? 'text-green-800' : 'text-ink')}>{c.label}</span>
            {c.sub && <span className="text-[0.7rem] text-muted">{c.sub}</span>}
          </div>
        ))}

        {hours.map((h) => (
          <div
            key={h}
            className="sticky left-0 z-10 border-t border-line bg-white pr-2 text-right text-[0.68rem] text-muted tabular-nums"
            style={{ gridColumn: 1, gridRow: `${rowOf(h)} / span ${60 / ROW_MIN}` }}
          >
            {formatHHMM(`${String(h / 60).padStart(2, '0')}:00`)}
          </div>
        ))}

        {columns.map((c, i) => {
          const col = i + 2
          const wd = weekdayOf(c.date)
          const dayStart = istToUtc(c.date, '00:00').getTime()
          const dayEnd = dayStart + 86_400_000
          return [
            <div
              key={`${c.key}-bg`}
              className="border-l border-line"
              style={{
                gridColumn: col,
                gridRow: `2 / span ${rows}`,
                backgroundImage: 'linear-gradient(to bottom, var(--color-line) 1px, transparent 1px)',
                backgroundSize: `100% calc(${ROW_H} * ${60 / ROW_MIN})`,
              }}
            />,
            ...rules
              .filter((r) => r.active && r.weekday === wd && r.doctor_id === c.doctorId)
              .map((r) => {
                const s = hhmmToMinutes(r.start_time.slice(0, 5))
                const e = hhmmToMinutes(r.end_time.slice(0, 5))
                return <div key={`${c.key}-r-${r.start_time}`} className="bg-green-50/70" style={{ gridColumn: col, gridRow: `${rowOf(s)} / span ${Math.max(1, (e - s) / ROW_MIN)}` }} />
              }),
            ...timeOff
              .filter((o) => (o.doctor_id == null || o.doctor_id === c.doctorId) && Date.parse(o.starts_at) < dayEnd && Date.parse(o.ends_at) > dayStart)
              .map((o, j) => {
                const s = Math.max(gridStart, Math.round((Math.max(Date.parse(o.starts_at), dayStart) - dayStart) / 60_000))
                const e = Math.min(gridEnd, Math.round((Math.min(Date.parse(o.ends_at), dayEnd) - dayStart) / 60_000))
                if (e <= s) return null
                return (
                  <div
                    key={`${c.key}-o-${j}`}
                    title={o.reason ?? 'Time off'}
                    className="z-[1] flex items-start justify-center overflow-hidden pt-1 text-[0.65rem] font-semibold text-muted"
                    style={{
                      gridColumn: col,
                      gridRow: `${rowOf(s)} / span ${Math.max(1, Math.round((e - s) / ROW_MIN))}`,
                      backgroundImage: 'repeating-linear-gradient(135deg, rgb(212 204 184 / 0.45) 0 6px, transparent 6px 12px)',
                    }}
                  >
                    {o.reason ?? (o.doctor_id ? 'Leave' : 'Holiday')}
                  </div>
                )
              }),
          ]
        })}

        {appointments.map((a) => {
          const ci = columns.findIndex((c) => c.date === utcToIstParts(new Date(a.start_at)).date && c.doctorId === a.doctor_id)
          if (ci < 0) return null
          const s = minutes(a.start_at)
          const dur = Math.max(ROW_MIN * 3, Math.round((Date.parse(a.end_at) - Date.parse(a.start_at)) / 60_000))
          return (
            <Link
              key={a.id}
              href={`/admin/appointments/${a.id}`}
              title={`${a.patient.name} · ${tx(a.service?.name as never, 'en')}`}
              className={cn('z-10 mx-0.5 overflow-hidden rounded-lg border-l-[3px] px-1.5 py-0.5 text-[0.7rem] leading-tight shadow-soft hover:z-20 hover:shadow-lift', tone[a.status] ?? tone.confirmed)}
              style={{ gridColumn: ci + 2, gridRow: `${rowOf(s)} / span ${Math.ceil(dur / ROW_MIN)}` }}
            >
              <span className="block truncate font-semibold">
                <span className="tabular-nums">{formatHHMM(utcToIstParts(new Date(a.start_at)).time)}</span> {a.patient.name}
              </span>
              <span className="block truncate opacity-80">
                {tx(a.service?.name as never, 'en')}
                {a.mode === 'video' ? ' · video' : ''}
                {a.arrived_at && a.status === 'confirmed' ? ' · arrived' : ''}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
