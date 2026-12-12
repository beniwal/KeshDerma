/**
 * Staff alerts on the admin app (Expo push): who gets which alert, per-phone preferences, logging,
 * forgetting uninstalled phones, and delivery receipts. Expo is never called: fetch is stubbed.
 */
import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { app_sessions, appointments, doctors, notification_log, patients, users } from '@/lib/db'
import { iso, isoIn } from '@/lib/db/time'
import { pushToStaff } from '@/lib/notify/staff-push'
import { checkPushReceipts } from '@/lib/notify/push'
import { PUT as pushToken } from '@/app/api/v1/staff/push-token/route'
import { addStaff, setupAppDb, TEST_PASSWORD } from '../support/app-db'
import { call, signInStaff } from '../support/api'

const db = await setupAppDb()
const DOCTOR_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_DOCTOR_ID = '11111111-1111-4111-8111-333333333333'
await db.insert(doctors).values({ id: OTHER_DOCTOR_ID, slug: 'dr-push-other', name: { en: 'Dr. Other' } })

await addStaff('reception@push.test', 'reception')
await addStaff('doctor@push.test', 'doctor', { doctorId: DOCTOR_ID })
await addStaff('other@push.test', 'doctor', { doctorId: OTHER_DOCTOR_ID })
await addStaff('editor@push.test', 'editor')

const token = (name: string) => `ExponentPushToken[${name}]`
const tokens: Record<string, string> = {}

type Sent = { to: string; title: string; body: string; data: Record<string, string> }
let sent: Sent[] = []
let ticketSeq = 0

function stubExpo(opts: { dead?: string[]; receipts?: Record<string, unknown> } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/push/getReceipts')) return Response.json({ data: opts.receipts ?? {} })
      const batch = JSON.parse(String(init.body)) as Sent[]
      sent.push(...batch)
      return Response.json({
        data: batch.map((m) => (opts.dead?.includes(m.to) ? { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: `ticket-${++ticketSeq}` })),
      })
    }),
  )
}

const recipientsOf = () => sent.map((m) => Object.entries(tokens).find(([, t]) => t === m.to)?.[0]).sort()

let ownAppointment: string

beforeAll(async () => {
  for (const name of ['reception', 'doctor', 'other', 'editor']) {
    const access = await signInStaff(`${name}@push.test`, { password: TEST_PASSWORD })
    tokens[name] = token(name)
    const res = await call(pushToken, 'PUT', '/api/v1/staff/push-token', { token: access, body: { push_token: tokens[name] } })
    expect(res.status).toBe(200)
    if (name === 'reception') {
      // Reception turns feedback alerts off on this phone.
      const prefs = await call(pushToken, 'PUT', '/api/v1/staff/push-token', { token: access, body: { push_token: tokens[name], prefs: { feedback: false } } })
      expect(prefs.data.prefs).toEqual({ feedback: false })
    }
  }
  const patientId = randomUUID()
  await db.insert(patients).values({ id: patientId, phone: '+919800001234', name: 'Asha' })
  const start = isoIn(60 * 24 * 2)
  ownAppointment = randomUUID()
  await db.insert(appointments).values({
    id: ownAppointment,
    doctor_id: DOCTOR_ID,
    service_id: '22222222-0000-4000-8000-000000000001',
    patient_id: patientId,
    mode: 'in_clinic',
    start_at: start,
    end_at: isoIn(20, start),
    block_end: isoIn(25, start),
    status: 'confirmed',
    source: 'online',
    payment_mode: 'at_clinic',
    fee_paise: 50000,
    locale: 'en',
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  sent = []
})

describe('who gets which alert', () => {
  it("sends booking alerts to the front desk and that appointment's doctor, without phone numbers", async () => {
    stubExpo()
    await pushToStaff({ kind: 'booking', body: 'New online booking AB12CD34: Asha (+919800001234) · Hair consultation · 16 Nov 10:00 am', appointmentId: ownAppointment })
    expect(recipientsOf()).toEqual(['doctor', 'reception'])
    expect(sent[0].body).toBe('New online booking AB12CD34: Asha · Hair consultation · 16 Nov 10:00 am')
    expect(sent[0].data).toEqual({ kind: 'booking', appointment_id: ownAppointment })
  })

  it('sends payment problems only to roles that can fix them', async () => {
    stubExpo()
    await pushToStaff({ kind: 'payment_issue', body: 'Refund failed at Razorpay.' })
    expect(recipientsOf()).toEqual(['reception'])
  })

  it('respects the per-phone preference, and gives editors feedback alerts', async () => {
    stubExpo()
    await pushToStaff({ kind: 'feedback', title: 'Low rating', body: '1/5 from Ravi' })
    expect(recipientsOf()).toEqual(['editor'])
  })

  it('stops alerting a phone that must now pass two-factor, until it does', async () => {
    stubExpo()
    // Reception's phone signed in without two-factor; the account then gets a factor.
    await db.update(users).set({ totp_secret: 'JBSWY3DPEHPK3PXP', totp_confirmed_at: iso() }).where(eq(users.email, 'reception@push.test'))
    try {
      await pushToStaff({ kind: 'booking', body: 'New online booking AB12CD34: Asha', appointmentId: ownAppointment })
      expect(recipientsOf()).toEqual(['doctor'])
    } finally {
      await db.update(users).set({ totp_secret: null, totp_confirmed_at: null }).where(eq(users.email, 'reception@push.test'))
    }
  })

  it('logs each push, and forgets a phone that uninstalled the app', async () => {
    stubExpo({ dead: [tokens.doctor] })
    await pushToStaff({ kind: 'booking', body: 'Cancelled AB12CD34', appointmentId: ownAppointment })
    // Ids are random: the latest rows are the last by time.
    const rows = await db.select().from(notification_log).where(eq(notification_log.template, 'staff_booking')).orderBy(asc(notification_log.created_at))
    const latest = rows.slice(-2)
    expect(latest.map((r) => r.status).sort()).toEqual(['failed', 'sent'])
    expect(latest.find((r) => r.status === 'failed')?.error).toBe('DeviceNotRegistered')
    const doctorSession = (await db.select({ push_token: app_sessions.push_token }).from(app_sessions).where(eq(app_sessions.push_token, tokens.doctor)))[0]
    expect(doctorSession).toBeUndefined()
  })

  it('never throws when Expo is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))))
    await expect(pushToStaff({ kind: 'payment_issue', body: 'Check payments' })).resolves.toBeUndefined()
    const last = (await db.select().from(notification_log).where(eq(notification_log.template, 'staff_payment_issue')).orderBy(asc(notification_log.created_at))).at(-1)
    expect(last).toMatchObject({ status: 'failed', error: 'offline' })
  })
})

describe('delivery receipts', () => {
  it('marks pushes delivered or failed once Expo reports back', async () => {
    stubExpo()
    await pushToStaff({ kind: 'payment_issue', body: 'Receipt check' })
    const row = (await db.select().from(notification_log).where(eq(notification_log.template, 'staff_payment_issue')).orderBy(asc(notification_log.created_at))).at(-1)!
    expect(row.status).toBe('sent')
    await db.update(notification_log).set({ created_at: iso(Date.now() - 20 * 60_000) }).where(eq(notification_log.id, row.id))
    stubExpo({ receipts: { [row.provider_message_id!]: { status: 'ok' } } })
    expect(await checkPushReceipts()).toBeGreaterThanOrEqual(1)
    expect((await db.select({ status: notification_log.status }).from(notification_log).where(eq(notification_log.id, row.id)))[0]?.status).toBe('delivered')
  })
})
