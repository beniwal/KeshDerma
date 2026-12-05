import 'server-only'
import { and, asc, count, desc, eq, inArray, or } from 'drizzle-orm'
import { db, appointments, enquiries, patients, staff, ENQUIRY_STATUSES } from '@/lib/db'
import { contains } from '@/lib/db/sql'
import { audit } from '@/lib/audit'
import { doctorScope, type StaffUser } from '@/lib/auth/staff-core'

/**
 * Call-back requests, website messages and the first step of online bookings (kind "booking": the
 * patient's details, kept so staff can call back if the booking is not finished). For staff with
 * the "enquiries" permission (changes need "enquiriesEdit"; callers check both). Shared by the
 * admin panel and the admin app.
 */
type Staff = Pick<StaffUser, 'id' | 'email' | 'role' | 'doctorId'>
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]
export { ENQUIRY_STATUSES }

export function isEnquiryStatus(v: unknown): v is EnquiryStatus {
  return typeof v === 'string' && (ENQUIRY_STATUSES as readonly string[]).includes(v)
}

export async function listEnquiries(opts: { status: EnquiryStatus | 'all'; q: string; page: number; pageSize: number }) {
  const q = opts.q.trim().slice(0, 80)
  const digits = q.replace(/\D/g, '')
  const where = and(
    opts.status !== 'all' ? eq(enquiries.status, opts.status) : undefined,
    // Without digits a phone search would match every row, so names only.
    q ? (digits.length >= 3 ? or(contains(enquiries.name, q), contains(enquiries.phone, digits)) : contains(enquiries.name, q)) : undefined,
  )
  const rows = await db.query.enquiries.findMany({
    columns: { id: true, kind: true, name: true, phone: true, email: true, concern: true, message: true, preferred_time: true, source_page: true, status: true, created_at: true },
    with: { assigned: { columns: { full_name: true } }, appointment: { columns: { ref: true, status: true } } },
    where,
    orderBy: [desc(enquiries.created_at)],
    limit: opts.pageSize,
    offset: (opts.page - 1) * opts.pageSize,
  })
  const total = db.select({ n: count() }).from(enquiries).where(where).get()?.n ?? 0
  return { rows, count: total }
}
export type EnquiryListRow = Awaited<ReturnType<typeof listEnquiries>>['rows'][number]

/** How many enquiries have each status (for the tabs). */
export function enquiryCounts(): Record<EnquiryStatus, number> {
  const rows = db.select({ status: enquiries.status, n: count() }).from(enquiries).groupBy(enquiries.status).all()
  const counts = Object.fromEntries(ENQUIRY_STATUSES.map((s) => [s, 0])) as Record<EnquiryStatus, number>
  for (const r of rows) counts[r.status] = r.n
  return counts
}

/** One enquiry, and the matching patient record if this user may see it (doctors: own patients only). */
export async function getEnquiryDetail(user: Staff, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const enquiry = db.select().from(enquiries).where(eq(enquiries.id, id)).get()
  if (!enquiry) return null
  const scope = doctorScope(user)
  const patient =
    db
      .select({ id: patients.id })
      .from(patients)
      .where(
        and(
          eq(patients.phone, enquiry.phone),
          scope ? inArray(patients.id, db.select({ id: appointments.patient_id }).from(appointments).where(eq(appointments.doctor_id, scope.doctorId))) : undefined,
        ),
      )
      .get() ?? null
  const appointment = enquiry.appointment_id
    ? (db
        .select({ id: appointments.id, ref: appointments.ref, status: appointments.status, start_at: appointments.start_at })
        .from(appointments)
        .where(and(eq(appointments.id, enquiry.appointment_id), scope ? eq(appointments.doctor_id, scope.doctorId) : undefined))
        .get() ?? null)
    : null
  const assignedTo = enquiry.assigned_to
    ? (db.select({ full_name: staff.full_name }).from(staff).where(eq(staff.user_id, enquiry.assigned_to)).get()?.full_name ?? null)
    : null
  return { enquiry, patientId: patient?.id ?? null, assignedTo, appointment }
}

/** Active staff an enquiry can be assigned to. */
export function assignableStaff(): { user_id: string; full_name: string }[] {
  return db.select({ user_id: staff.user_id, full_name: staff.full_name }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.full_name)).all()
}

export type EnquiryPatch = { status?: EnquiryStatus; assigned_to?: string | null; notes?: string | null }

/**
 * Changes status, assignee and notes (only the fields given). Returns 'not_found', or
 * 'bad_assignee' when the assignee isn't an active staff member.
 */
export async function updateEnquiry(user: Staff, id: string, patch: EnquiryPatch): Promise<'ok' | 'not_found' | 'bad_assignee'> {
  const before = db
    .select({ status: enquiries.status, assigned_to: enquiries.assigned_to, notes: enquiries.notes })
    .from(enquiries)
    .where(eq(enquiries.id, id))
    .get()
  if (!before) return 'not_found'
  if (patch.assigned_to && !db.select({ id: staff.user_id }).from(staff).where(and(eq(staff.user_id, patch.assigned_to), eq(staff.active, true))).get()) {
    return 'bad_assignee'
  }
  const after: EnquiryPatch = {}
  if (patch.status !== undefined) after.status = patch.status
  if (patch.assigned_to !== undefined) after.assigned_to = patch.assigned_to || null
  if (patch.notes !== undefined) after.notes = patch.notes || null
  if (!Object.keys(after).length) return 'ok'
  db.update(enquiries).set(after).where(eq(enquiries.id, id)).run()
  const onlyStatus = Object.keys(after).length === 1 && after.status !== undefined
  await audit(user, onlyStatus ? 'enquiry.status' : 'enquiry.update', 'enquiry', id, { before, after })
  return 'ok'
}
