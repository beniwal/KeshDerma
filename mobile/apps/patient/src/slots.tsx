import type { AvailabilityResponse } from '@keshderma/contract'
import { relativeDay } from '@keshderma/shared'
import { SlotPicker } from '@keshderma/ui'
import { useLang } from './lang'

/** The shared slot picker with the patient's language. */
export function Slots(props: { days: AvailabilityResponse['days']; selected: string | null; onSelect: (start: string) => void }) {
  const { s, lang } = useLang()
  return (
    <SlotPicker
      {...props}
      labels={{
        day: (d) => relativeDay(d, undefined, lang),
        closed: (reason, note) => `${s.book.closed[reason] ?? s.book.closed.closed}${note ? ` · ${note}` : ''}`,
        noTimes: s.book.noTimes,
        noDates: s.book.noDates,
      }}
    />
  )
}
