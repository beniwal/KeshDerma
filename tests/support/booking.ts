import { sql } from './auth'

export const DOCTOR = '11111111-1111-4111-8111-111111111111'
export const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, ₹500, both payment options

/**
 * Books a slot straight in the dev database, the way bookAppointment() in src/lib/db/procedures.ts
 * does (e2e tests can't import it: it is server-only). Online bookings with a fee start as `held`.
 * When the slot is taken the no-overlap trigger throws an error mentioning "appointments_no_overlap".
 */
export async function insertBooking(p: {
  start: string | Date
  name: string
  phone: string
  email?: string | null
  paymentMode: 'online' | 'at_clinic'
  source: 'online' | 'walk_in' | 'phone' | 'admin'
  tokenHash: string | null
  holdMinutes?: number
  doctorId?: string
  serviceId?: string
}): Promise<{ id: string; ref: string; status: string }> {
  const doctorId = p.doctorId ?? DOCTOR
  const serviceId = p.serviceId ?? HAIR
  const [service] = await sql<{ duration_min: number; fee_paise: number }>('select duration_min, fee_paise from services where id = ?', [serviceId])
  const [doctor] = await sql<{ buffer_min: number }>('select buffer_min from doctors where id = ?', [doctorId])
  const start = new Date(p.start)
  const end = new Date(start.getTime() + service.duration_min * 60_000)
  const blockEnd = new Date(end.getTime() + doctor.buffer_min * 60_000)
  const status = p.paymentMode === 'online' && service.fee_paise > 0 ? 'held' : 'confirmed'
  const holdExpiresAt = status === 'held' ? new Date(Date.now() + (p.holdMinutes ?? 10) * 60_000) : null

  const [patient] = await sql<{ id: string }>(
    `insert into patients (phone, name, email) values (?, ?, ?)
     on conflict (phone) do update set name = excluded.name, email = coalesce(excluded.email, patients.email)
     returning id`,
    [p.phone, p.name, p.email ?? null],
  )
  const [row] = await sql<{ id: string; ref: string; status: string }>(
    `insert into appointments (doctor_id, service_id, patient_id, mode, start_at, end_at, block_end, status, hold_expires_at, source, payment_mode, fee_paise, manage_token_hash, locale)
     values (?, ?, ?, 'in_clinic', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en')
     returning id, ref, status`,
    [doctorId, serviceId, patient.id, start, end, blockEnd, status, holdExpiresAt, p.source, p.paymentMode, service.fee_paise, p.tokenHash],
  )
  return row
}
