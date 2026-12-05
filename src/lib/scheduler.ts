/**
 * Scheduled jobs. Once a minute the server checks which jobs are due (times in UTC) and calls their
 * route on itself with `Authorization: Bearer <CRON_SECRET>`, so each job runs in a normal request
 * and can revalidate cached pages. The site runs as one process, so each job runs once.
 *
 * Needs CRON_SECRET. Set DISABLE_SCHEDULER=1 to turn it off (e.g. when an external cron calls the
 * routes instead).
 */
type Job = { path: string; due: (minute: number, hour: number) => boolean }

const JOBS: Job[] = [
  // Release unpaid booking holds.
  { path: '/api/cron/expire-holds', due: () => true },
  // Alert the front desk to online bookings left unfinished, so they can call the patient back.
  { path: '/api/cron/booking-follow-ups', due: (m) => m % 5 === 2 },
  // WhatsApp/email reminders before appointments.
  { path: '/api/cron/reminders', due: (m) => m % 10 === 0 },
  // Publish scheduled blog posts.
  { path: '/api/cron/publish-scheduled', due: (m) => m % 15 === 0 },
  // Refresh Google reviews at 00:15, 06:15, 12:15 and 18:15 UTC.
  { path: '/api/cron/reviews', due: (m, h) => m === 15 && h % 6 === 0 },
  // Delivery receipts for app push notifications.
  { path: '/api/cron/push-receipts', due: (m) => m % 15 === 5 },
  // Clean up old app sign-in codes, idempotency records and ended sessions, and cancel App Review
  // test bookings once they are an hour old.
  { path: '/api/cron/app-maintenance', due: (m) => m === 40 },
]

const globalForScheduler = globalThis as unknown as { keshdermaScheduler?: boolean }

export function startScheduler(): void {
  if (globalForScheduler.keshdermaScheduler) return
  const secret = process.env.CRON_SECRET?.trim()
  if (process.env.DISABLE_SCHEDULER === '1') return
  if (!secret) {
    console.warn('[scheduler] CRON_SECRET is not set, so scheduled jobs (reminders, hold expiry, unfinished-booking alerts, scheduled posts, reviews, push receipts, app clean-up) will not run.')
    return
  }
  globalForScheduler.keshdermaScheduler = true
  const base = `http://127.0.0.1:${process.env.PORT || 3100}`

  const tick = () => {
    const now = new Date()
    for (const job of JOBS.filter((j) => j.due(now.getUTCMinutes(), now.getUTCHours()))) {
      fetch(base + job.path, { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(55_000) })
        .then((res) => {
          if (!res.ok) console.error(`[scheduler] ${job.path} answered ${res.status}`)
        })
        .catch((err) => console.error(`[scheduler] ${job.path} failed:`, err instanceof Error ? err.message : err))
    }
    schedule()
  }
  // Fire a second after each minute starts, so a slow job never shifts the timetable.
  const schedule = () => setTimeout(tick, 60_000 - (Date.now() % 60_000) + 1_000).unref()
  schedule()
}
