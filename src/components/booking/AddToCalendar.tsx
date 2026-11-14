import { CalendarPlus, Download } from 'lucide-react'

/** Google Calendar template link + .ics download (Apple Calendar, Outlook). No JavaScript. */
export function AddToCalendar({ googleUrl, icsUrl, labels }: { googleUrl: string; icsUrl: string; labels: { add: string; google: string; ics: string } }) {
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-ink">{labels.add}</p>
      <div className="grid grid-cols-2 gap-2">
        <a
          href={googleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-green-900 hover:border-green-700"
        >
          <CalendarPlus className="size-4" aria-hidden />
          {labels.google}
        </a>
        <a
          href={icsUrl}
          download
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold text-green-900 hover:border-green-700"
        >
          <Download className="size-4" aria-hidden />
          {labels.ics}
        </a>
      </div>
    </div>
  )
}
