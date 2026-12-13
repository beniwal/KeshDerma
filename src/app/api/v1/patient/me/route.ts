import { eq } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ok, parse } from '@/lib/api/v1/http'
import { patientProfile } from '@/lib/api/v1/auth'
import { profileUpdateRequest, type PatientProfile } from '@/lib/api/v1/contract/patient'
import { db, patients } from '@/lib/db'
import { audit, patientActor } from '@/lib/audit'
import { deletePatientAccount } from '@/lib/patients/account'

export const GET = withApi({ auth: 'patient' }, async ({ patient }) => ok<PatientProfile>(patientProfile(patient)))

/** Name, email and message language. */
export const PATCH = withApi({ auth: 'patient' }, async ({ patient, body }) => {
  const input = parse(profileUpdateRequest, body)
  const after = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.email !== undefined ? { email: input.email || null } : {}),
    ...(input.locale !== undefined ? { locale: input.locale } : {}),
  }
  await db.update(patients).set(after).where(eq(patients.id, patient.id))
  const [updated] = await db.select().from(patients).where(eq(patients.id, patient.id))
  await audit(patientActor(patient.id), 'patient.profile_update', 'patient', patient.id, { before: { name: patient.name, email: patient.email, locale: patient.locale }, after })
  return ok<PatientProfile>(patientProfile(updated))
})

/** Deletes the account: upcoming appointments are cancelled and the profile is anonymised. */
export const DELETE = withApi({ auth: 'patient' }, async ({ patient }) => {
  const res = await deletePatientAccount(patient.id)
  return ok({ deleted: true, cancelled_appointments: res.cancelled })
})
