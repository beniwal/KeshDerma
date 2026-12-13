import { randomUUID } from 'node:crypto'
import { transaction } from './auth'

export const DOCTOR = '11111111-1111-4111-8111-111111111111'
export const HAIR = '22222222-0000-4000-8000-000000000001' // 20 min, ₹500, both payment options

/**
 * Books a slot straight in the dev database, the way bookAppointment() in src/lib/db/procedures.ts
 * does (e2e tests can't import it: it is server-only): in one transaction, it locks the doctor row,
 * so it queues behind bookings the dev server is making for the same doctor, then checks for an
 * overlapping live (held or confirmed) booking. Online bookings with a fee start as `held`.
 * When the slot is taken it throws an Error whose message includes "appointments_no_overlap" (the
 * app's SLOT_TAKEN code), and nothing is written.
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
  return transaction(async (q) => {
    const [doctor] = await q<{ buffer_min: number }>('select buffer_min from doctors where id = ? for update', [doctorId])
    const [service] = await q<{ duration_min: number; fee_paise: number }>('select duration_min, fee_paise from services where id = ?', [serviceId])
    // Timestamps are stored as UTC ISO strings, so comparing them as text is time order.
    const start = new Date(p.start)
    const end = new Date(start.getTime() + service.duration_min * 60_000)
    const blockEnd = new Date(end.getTime() + doctor.buffer_min * 60_000)
    const status = p.paymentMode === 'online' && service.fee_paise > 0 ? 'held' : 'confirmed'
    const holdExpiresAt = status === 'held' ? new Date(Date.now() + (p.holdMinutes ?? 10) * 60_000).toISOString() : null

    const clash = await q(
      `select id from appointments
        where doctor_id = ? and status in ('held', 'confirmed') and start_at < ? and block_end > ?
        limit 1`,
      [doctorId, blockEnd.toISOString(), start.toISOString()],
    )
    if (clash.length) throw new Error('appointments_no_overlap: the slot is taken')

    await q(
      `insert into patients (phone, name, email) values (?, ?, ?)
       on duplicate key update name = values(name), email = coalesce(values(email), patients.email)`,
      [p.phone, p.name, p.email ?? null],
    )
    const [patient] = await q<{ id: string }>('select id from patients where phone = ?', [p.phone])
    const id = randomUUID()
    await q(
      `insert into appointments (id, doctor_id, service_id, patient_id, mode, start_at, end_at, block_end, status, hold_expires_at, source, payment_mode, fee_paise, manage_token_hash, locale)
       values (?, ?, ?, ?, 'in_clinic', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en')`,
      [
        id,
        doctorId,
        serviceId,
        patient.id,
        start.toISOString(),
        end.toISOString(),
        blockEnd.toISOString(),
        status,
        holdExpiresAt,
        p.source,
        p.paymentMode,
        service.fee_paise,
        p.tokenHash,
      ],
    )
    const [row] = await q<{ id: string; ref: string; status: string }>('select id, ref, status from appointments where id = ?', [id])
    return row
  })
}
