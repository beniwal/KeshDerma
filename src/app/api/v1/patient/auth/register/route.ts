import { and, eq, isNull } from 'drizzle-orm'
import { withApi } from '@/lib/api/v1/handler'
import { ApiError, ok, parse } from '@/lib/api/v1/http'
import { issuePatientSession } from '@/lib/api/v1/auth'
import { verifyRegistrationTicket } from '@/lib/api/v1/tokens'
import { registerRequest, type RegisterResponse } from '@/lib/api/v1/contract/patient'
import { db, patients } from '@/lib/db'
import { audit, patientActor } from '@/lib/audit'

/** Sign-up after a new number was verified: name, optional email and language. */
export const POST = withApi({ auth: 'none' }, async ({ body, client }) => {
  const input = parse(registerRequest, body)
  const phone = await verifyRegistrationTicket(input.registration_ticket)
  if (!phone) throw new ApiError(401, 'registration_invalid', 'This sign-up has expired. Enter your number again.')
  // The number may have booked on the website meanwhile: that record is theirs.
  let patient = db.select().from(patients).where(and(eq(patients.phone, phone), isNull(patients.deleted_at))).get()
  if (!patient) {
    patient = db
      .insert(patients)
      .values({ phone, name: input.name, email: input.email || null, locale: input.locale })
      .onConflictDoNothing({ target: patients.phone })
      .returning()
      .get() ?? db.select().from(patients).where(eq(patients.phone, phone)).get()!
    await audit(patientActor(patient.id), 'patient.app_signup', 'patient', patient.id)
  }
  const response: RegisterResponse = await issuePatientSession(patient, input.device, client.version)
  return ok(response, 201)
})
