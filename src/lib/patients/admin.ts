import 'server-only'
import { and, count, desc, eq, inArray, or } from 'drizzle-orm'
import { db, appointments, invoices, patients, payments, testimonials } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { audit } from '@/lib/audit'
import { can, doctorScope, type StaffUser } from '@/lib/auth/staff-core'

/**
 * Patients for staff with the "patients" permission (the caller checks it), shared by the admin
 * panel and the admin app. Doctors see only patients who have an appointment with them, and only
 * those visits and payments.
 */
type Staff = Pick<StaffUser, 'id' | 'email' | 'role' | 'doctorId'>

const ownPatientIds = (doctorId: string) => db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, doctorId))

export async function listPatients(user: Staff, opts: { q: string; page: number; pageSize: number }) {
  const scope = doctorScope(user)
  const q = opts.q.trim().slice(0, 80)
  const digits = q.replace(/\D/g, '')
  const where = and(
    scope ? inArray(patients.id, ownPatientIds(scope.doctorId)) : undefined,
    q ? (digits.length >= 4 ? or(contains(patients.name, q), contains(patients.phone, digits)) : or(contains(patients.name, q), contains(patients.email, q))) : undefined,
  )
  const rows = db.query.patients
    .findMany({
      columns: { id: true, name: true, phone: true, email: true, locale: true, created_at: true },
      with: { appointments: { columns: { start_at: true, status: true }, where: scope ? eq(appointments.doctor_id, scope.doctorId) : undefined } },
      where,
      orderBy: [desc(patients.created_at)],
      limit: opts.pageSize,
      offset: (opts.page - 1) * opts.pageSize,
    })
    .sync()
  const total = db.select({ n: count() }).from(patients).where(where).get()?.n ?? 0
  return { rows, count: total }
}
export type PatientListRow = Awaited<ReturnType<typeof listPatients>>['rows'][number]

/** Visit count, the last visit and the next live appointment (expired holds don't count). */
export function lastAndNextVisit(appts: { start_at: string; status: string }[], now = Date.now()) {
  const live = appts.filter((a) => a.status !== 'expired')
  const last = live.filter((a) => Date.parse(a.start_at) < now).sort((a, b) => b.start_at.localeCompare(a.start_at))[0] ?? null
  const next =
    live.filter((a) => Date.parse(a.start_at) >= now && (a.status === 'confirmed' || a.status === 'held')).sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null
  return { visits: live.length, last, next }
}

/** A patient with their visits, and payments, invoices and feedback where the role allows. */
export async function getPatientDetail(user: Staff, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const patient = db.select().from(patients).where(eq(patients.id, id)).get()
  if (!patient) return null
  const scope = doctorScope(user)
  const visits = db.query.appointments
    .findMany({
      columns: { id: true, ref: true, start_at: true, status: true, mode: true, source: true, fee_paise: true, payment_mode: true },
      with: { service: { columns: { name: true } } },
      where: and(eq(appointments.patient_id, id), scope ? eq(appointments.doctor_id, scope.doctorId) : undefined),
      orderBy: [desc(appointments.start_at)],
    })
    .sync()
  if (scope && !visits.length) return null
  const ownAppointments = scope ? db.select({ id: appointments.id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId)) : undefined
  const paymentRows = can(user, 'payments')
    ? db
        .select({
          id: payments.id,
          amount_paise: payments.amount_paise,
          refunded_paise: payments.refunded_paise,
          status: payments.status,
          method: payments.method,
          provider: payments.provider,
          purpose: payments.purpose,
          paid_at: payments.paid_at,
          created_at: payments.created_at,
        })
        .from(payments)
        .where(and(eq(payments.patient_id, id), ownAppointments ? inArray(payments.appointment_id, ownAppointments) : undefined))
        .orderBy(desc(payments.created_at))
        .all()
    : []
  const invoiceRows = can(user, 'payments')
    ? db
        .select({ id: invoices.id, number: invoices.number, kind: invoices.kind, total_paise: invoices.total_paise, issued_at: invoices.issued_at })
        .from(invoices)
        .where(eq(invoices.patient_id, id))
        .orderBy(desc(invoices.issued_at))
        .all()
    : []
  const feedback = can(user, 'feedback')
    ? db
        .select({ id: testimonials.id, rating: testimonials.rating, body: testimonials.body, status: testimonials.status, created_at: testimonials.created_at })
        .from(testimonials)
        .where(eq(testimonials.patient_id, id))
        .orderBy(desc(testimonials.created_at))
        .all()
    : []
  return { patient, visits, payments: paymentRows, invoices: invoiceRows, feedback, editable: canEditPatients(user) }
}

/** Contact details and notes are edited by the front desk (owner, reception). */
export function canEditPatients(user: Pick<StaffUser, 'role'>): boolean {
  return user.role === 'owner' || user.role === 'reception'
}

export type PatientContactInput = { name: string; email: string | null; locale: 'en' | 'hi'; notes: string | null }

/** Saves contact details and notes. The caller checks canEditPatients. Returns false when the patient is gone. */
export async function updatePatientContact(user: Staff, id: string, input: PatientContactInput): Promise<boolean> {
  const before = db
    .select({ name: patients.name, email: patients.email, locale: patients.locale, notes: patients.notes })
    .from(patients)
    .where(eq(patients.id, id))
    .get()
  if (!before) return false
  const after = { name: input.name, email: input.email || null, locale: input.locale, notes: input.notes || null }
  db.update(patients).set(after).where(eq(patients.id, id)).run()
  await audit(user, 'patient.update', 'patient', id, { before, after })
  return true
}
