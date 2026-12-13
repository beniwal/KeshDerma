/**
 * Fills a STAGING database with made-up patients, appointments, desk payments, call-back requests
 * and feedback, so App Review and the store screenshots show a working clinic with no real patient
 * data. With --reviewer it also creates the App Review staff login (front desk role, so no
 * two-factor). See docs/STORE-SUBMISSION.md.
 *
 *   DATABASE_URL=mysql://…/keshderma_staging pnpm demo-data --staging [--reviewer <email> <password (10+ characters)>]
 *
 * Run it again the day before a review or screenshots: the demo rows are replaced, dated from that
 * day, so "Today" is busy. Anything else (say, a walk-in the reviewer added) is left alone.
 *
 * Safety:
 * - The first run needs a database with no patients at all, and marks it as a demo database (the
 *   `demo_database` setting). Later runs need that mark, so this can never touch live.
 * - Nothing is sent, and reminders and feedback requests are marked as already sent. Run it on a
 *   server with no WhatsApp, SMS or email keys all the same: staff can press "resend" in the app.
 * - Demo patients' numbers start +91 90000 100.
 */
import bcrypt from 'bcryptjs'
import { and, asc, eq, gt, inArray, like, lt, or } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/lib/db/connection'
import { appointments, doctors, enquiries, patients, payments, services, settings, staff, testimonials, users } from '../src/lib/db/schema'

for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

const args = process.argv.slice(2)
if (!args.includes('--staging')) {
  console.error('Usage: pnpm demo-data --staging [--reviewer <email> <password>]\nOnly for a staging database: it adds made-up patients and bookings.')
  process.exit(1)
}
const reviewerAt = args.indexOf('--reviewer')
const reviewer = reviewerAt >= 0 ? { email: args[reviewerAt + 1]?.trim().toLowerCase(), password: args[reviewerAt + 2] ?? '' } : null
if (reviewer && (!reviewer.email?.includes('@') || reviewer.password.length < 10)) {
  console.error('--reviewer needs an email and a password of 10+ characters.')
  process.exit(1)
}

const DEMO_PHONE = '+9190000100'
const db = openDatabase()
const MARK = 'demo_database'

async function main() {
const [markRow] = await db.select({ key: settings.key }).from(settings).where(eq(settings.key, MARK))
const marked = Boolean(markRow)
const patientCount = (await db.select({ id: patients.id }).from(patients)).length
if (!marked && patientCount > 0) {
  console.error(`This database already has ${patientCount} patient(s) and isn't a demo database. Demo data is only for an empty staging database; nothing was changed.`)
  process.exitCode = 1
  return
}

if (reviewer) {
  const now = new Date().toISOString()
  const hash = bcrypt.hashSync(reviewer.password, 12)
  const email = reviewer.email as string
  await db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).for('update')
    const userId = existing?.id ?? randomUUID()
    if (existing) await tx.update(users).set({ password_hash: hash, password_changed_at: now }).where(eq(users.id, userId))
    else await tx.insert(users).values({ id: userId, email, password_hash: hash, password_changed_at: now })
    await tx
      .insert(staff)
      .values({ user_id: userId, full_name: 'App Review', email, role: 'reception', active: true })
      .onDuplicateKeyUpdate({ set: { role: 'reception', active: true } })
  })
  console.log(`✓ Reviewer login ${reviewer.email} (front desk role).`)
}

const [doctor] = await db.select().from(doctors).where(eq(doctors.active, true)).orderBy(asc(doctors.sort)).limit(1)
const serviceRows = await db.select().from(services).where(eq(services.active, true))
if (!doctor || serviceRows.length === 0) {
  console.error('No active doctor or service. Run `pnpm db:setup` first.')
  process.exitCode = 1
  return
}

// Stable "random" choices, so every staging server gets the same demo clinic.
let seed = 20261115
const pick = <T>(list: readonly T[]): T => {
  seed = (seed * 48271) % 2147483647
  return list[seed % list.length]
}

const PEOPLE = [
  ['Asha Verma', 'en'], ['Rohit Agarwal', 'en'], ['Priya Nair', 'en'], ['Imran Qureshi', 'hi'], ['Kavita Joshi', 'hi'], ['Sandeep Yadav', 'hi'],
  ['Meera Iyer', 'en'], ['Arjun Malhotra', 'en'], ['Neha Gupta', 'en'], ['Vikram Rathore', 'hi'], ['Pooja Choudhary', 'hi'], ['Rakesh Meena', 'hi'],
] as const
const CONCERNS = [
  'Hair fall for the last six months',
  'Dandruff and an itchy scalp',
  'Acne marks on both cheeks',
  'Pigmentation after summer',
  'Thinning at the crown',
  'Very dry skin this winter',
  'Follow-up on the oil and diet plan',
  null,
]

const istDate = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10)
const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`)
const addDays = (date: string, days: number) => istDate(new Date(at(date, '12:00').getTime() + days * 86_400_000))
const minutes = (d: Date, n: number) => new Date(d.getTime() + n * 60_000)
const iso = (d: Date) => d.toISOString()

const now = new Date()
const today = istDate(now)
// 50 minutes apart: the longest service (40 min) plus the doctor's buffer fits between them.
const TIMES = ['10:00', '10:50', '11:40', '12:30', '17:00', '17:50', '18:40', '19:30']

const counts = { patients: 0, appointments: 0, payments: 0, enquiries: 0, feedback: 0 }

await db.transaction(async (tx) => {
  if (marked) {
    // Replace the previous run's rows (refunds go with their payments; logs keep a null link).
    const oldPatients = (await tx.select({ id: patients.id }).from(patients).where(like(patients.phone, `${DEMO_PHONE}%`))).map((p) => p.id)
    if (oldPatients.length) {
      const oldAppointments = (await tx.select({ id: appointments.id }).from(appointments).where(inArray(appointments.patient_id, oldPatients))).map((a) => a.id)
      await tx
        .delete(payments)
        .where(oldAppointments.length ? or(inArray(payments.patient_id, oldPatients), inArray(payments.appointment_id, oldAppointments)) : inArray(payments.patient_id, oldPatients))
      await tx.delete(testimonials).where(inArray(testimonials.patient_id, oldPatients))
      await tx.delete(appointments).where(inArray(appointments.patient_id, oldPatients))
      await tx.delete(patients).where(inArray(patients.id, oldPatients))
    }
    await tx.delete(enquiries).where(like(enquiries.phone, `${DEMO_PHONE}%`))
  } else {
    await tx.insert(settings).values({ key: MARK, value: true })
  }

  const people: (typeof patients.$inferSelect)[] = []
  for (const [i, [name, locale]] of PEOPLE.entries()) {
    counts.patients++
    const id = randomUUID()
    await tx
      .insert(patients)
      .values({ id, name, locale, phone: `${DEMO_PHONE}${String(i + 1).padStart(2, '0')}`, email: i % 3 === 0 ? `${name.split(' ')[0].toLowerCase()}@example.com` : null, created_at: iso(new Date(now.getTime() - 40 * 86_400_000)) })
    const [row] = await tx.select().from(patients).where(eq(patients.id, id))
    people.push(row)
  }

  const completedVisits: { id: string; patientId: string; fee: number; paidAt: Date; serviceName: string }[] = []
  for (let offset = -10; offset <= 6; offset++) {
    const date = addDays(today, offset)
    if (offset !== 0 && at(date, '12:00').getUTCDay() === 0) continue // closed on Sundays (but "Today" is never empty)
    const perDay = offset === 0 ? 6 : 3 + (Math.abs(offset) % 3)
    const times = TIMES.filter((_, i) => i % Math.ceil(TIMES.length / perDay) === 0 || offset === 0).slice(0, perDay)
    for (const time of times) {
      const service = pick(serviceRows)
      const patient = pick(people)
      const start = at(date, time)
      const end = minutes(start, service.duration_min)
      const mode = service.modes.includes('in_clinic') ? (service.modes.includes('video') && pick([0, 0, 0, 1]) ? 'video' : 'in_clinic') : 'video'
      const past = end < now
      const roll = pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
      const status = past ? (roll === 0 ? 'no_show' : roll === 1 ? 'cancelled' : 'completed') : roll === 1 && offset > 1 ? 'cancelled' : 'confirmed'
      const arrived = status === 'completed' || (offset === 0 && !past && start < minutes(now, 60) && status === 'confirmed')
      const created = new Date(Math.min(now.getTime(), start.getTime() - 2 * 86_400_000))
      // Something the reviewer booked may hold this slot: skip it (live bookings only block).
      const blockEnd = iso(minutes(end, doctor.buffer_min))
      const [clash] = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.doctor_id, doctor.id),
            inArray(appointments.status, ['held', 'confirmed']),
            lt(appointments.start_at, blockEnd),
            gt(appointments.block_end, iso(start)),
          ),
        )
        .limit(1)
      if (clash && (status === 'confirmed')) continue
      const row = { id: randomUUID() }
      {
        await tx
          .insert(appointments)
          .values({
            id: row.id,
            doctor_id: doctor.id,
            service_id: service.id,
            patient_id: patient.id,
            mode,
            start_at: iso(start),
            end_at: iso(end),
            block_end: blockEnd,
            status,
            source: pick(['online', 'online', 'online', 'phone', 'walk_in'] as const),
            payment_mode: 'at_clinic',
            fee_paise: service.fee_paise,
            concern: pick(CONCERNS),
            locale: patient.locale,
            arrived_at: arrived ? iso(minutes(start, -10)) : null,
            completed_at: status === 'completed' ? iso(end) : null,
            cancelled_at: status === 'cancelled' ? iso(minutes(created, 60)) : null,
            cancelled_by: status === 'cancelled' ? 'patient' : null,
            cancel_reason: status === 'cancelled' ? 'Travelling that week' : null,
            // Nothing must go out from staging: mark reminders and feedback requests as done.
            reminder_24h_sent_at: iso(now),
            reminder_2h_sent_at: iso(now),
            feedback_requested_at: status === 'completed' ? iso(now) : null,
            created_at: iso(created),
          })
      }
      counts.appointments++
      if (status === 'completed' && service.fee_paise > 0) {
        completedVisits.push({ id: row.id, patientId: patient.id, fee: service.fee_paise, paidAt: end, serviceName: service.name.en })
      }
    }
  }

  for (const [i, v] of completedVisits.entries()) {
    const method = i % 3 === 0 ? 'cash' : 'upi'
    await tx
      .insert(payments)
      .values({
        appointment_id: v.id,
        patient_id: v.patientId,
        purpose: v.serviceName,
        amount_paise: v.fee,
        status: 'captured',
        method,
        provider: method === 'cash' ? 'cash' : 'manual',
        paid_at: iso(v.paidAt),
        receipt_sent_at: iso(v.paidAt),
        created_at: iso(v.paidAt),
      })
    counts.payments++
  }

  const ENQUIRIES = [
    ['Deepak Saini', 'Hair fall after typhoid', 'new', 'Evening, after 6 pm'],
    ['Sunita Rawat', 'Dark circles and dull skin', 'new', 'Morning'],
    ['Farhan Ali', 'Beard patches', 'contacted', 'Any time'],
    ['Lata Kumari', 'Grey hair at 25', 'booked', 'Weekend'],
    ['Mohit Bansal', 'Scalp psoriasis', 'closed', 'Afternoon'],
  ] as const
  for (const [i, [name, concern, status, preferred]] of ENQUIRIES.entries()) {
    await tx
      .insert(enquiries)
      .values({
        name,
        phone: `${DEMO_PHONE}${String(50 + i).padStart(2, '0')}`,
        concern,
        message: `I would like a call back about: ${concern.toLowerCase()}.`,
        preferred_time: preferred,
        status,
        consent: true,
        locale: i % 2 ? 'hi' : 'en',
        source_page: '/en/contact',
        created_at: iso(minutes(now, -(i * 9 + 2) * 60)),
      })
    counts.enquiries++
  }

  const FEEDBACK = [
    [5, 'Doctor explained everything patiently. My hair fall has reduced a lot in two months.', true],
    [4, 'Good treatment. The waiting time was a little long on Saturday.', false],
    [2, 'Could not get through on the phone to move my appointment.', false],
  ] as const
  for (const [i, [rating, body, consent]] of FEEDBACK.entries()) {
    const person = people[i]
    await tx
      .insert(testimonials)
      .values({
        patient_name: person.name,
        display_name: `${person.name.split(' ')[0]} ${person.name.split(' ')[1][0]}.`,
        city: 'Jaipur',
        rating,
        body,
        locale: 'en',
        source: 'feedback_form',
        publish_consent: consent,
        status: 'pending',
        patient_id: person.id,
        created_at: iso(minutes(now, -(i + 1) * 300)),
      })
    counts.feedback++
  }
})

console.log(
  `✓ Demo clinic added: ${counts.patients} patients, ${counts.appointments} appointments (10 days back, 6 ahead), ${counts.payments} desk payments, ${counts.enquiries} call-back requests, ${counts.feedback} feedback entries.`,
)
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
  .finally(() => db.$client.end())
