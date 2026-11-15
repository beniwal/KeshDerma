// Copied from src/lib/api/v1/contract by scripts/sync-contract.mjs. Edit the original, then run pnpm contract:sync.
import { z } from 'zod'
import { deviceSchema, PLATFORMS } from './common'

/** Same list as STAFF_ROLES in the database schema (a unit test keeps them equal). */
export const STAFF_ROLES = ['owner', 'doctor', 'reception', 'editor'] as const

/** Issued at sign-in and on every refresh. Send the access token as `Authorization: Bearer …`. */
export const tokenPairSchema = z.object({
  token_type: z.literal('Bearer'),
  access_token: z.string(),
  access_expires_in: z.number(),
  refresh_token: z.string(),
  refresh_expires_at: z.string(),
})
export type TokenPair = z.infer<typeof tokenPairSchema>

export const staffProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  full_name: z.string(),
  role: z.enum(STAFF_ROLES),
  doctor_id: z.string().nullable(),
})
export type StaffProfile = z.infer<typeof staffProfileSchema>

// --- Staff sign-in -------------------------------------------------------------------------------

export const staffLoginRequest = z.object({
  email: z.string().trim().toLowerCase().min(3).max(254),
  password: z.string().min(1).max(200),
  device: deviceSchema,
})

/**
 * Signed in, or a two-factor step first. With a ticket (valid 5 minutes), call mfa/verify, after
 * mfa/enroll when the account has no authenticator yet.
 */
export const staffLoginResponse = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), tokens: tokenPairSchema, user: staffProfileSchema }),
  z.object({ status: z.literal('mfa_required'), mfa_ticket: z.string() }),
  z.object({ status: z.literal('mfa_enroll_required'), mfa_ticket: z.string() }),
])
export type StaffLoginResponse = z.infer<typeof staffLoginResponse>

export const mfaEnrollRequest = z.object({ mfa_ticket: z.string().min(1) })
/** Open otpauth_uri with the authenticator app, or show the secret to type in. */
export const mfaEnrollResponse = z.object({ secret: z.string(), otpauth_uri: z.string() })
export type MfaEnrollResponse = z.infer<typeof mfaEnrollResponse>

export const mfaVerifyRequest = z.object({
  mfa_ticket: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
  device: deviceSchema,
})
export const mfaVerifyResponse = z.object({ status: z.literal('ok'), tokens: tokenPairSchema, user: staffProfileSchema })
export type MfaVerifyResponse = z.infer<typeof mfaVerifyResponse>

// --- Sessions (staff and patients) -------------------------------------------------------------

export const refreshRequest = z.object({ refresh_token: z.string().min(1).max(200) })
export const refreshResponse = z.object({ tokens: tokenPairSchema })
export type RefreshResponse = z.infer<typeof refreshResponse>
export const logoutRequest = z.object({ refresh_token: z.string().min(1).max(200) })

// --- Signed-in staff -----------------------------------------------------------------------------

/** The signed-in user and, per admin section, whether they may open it (for showing or hiding parts of the app). */
export const staffMeResponse = z.object({
  user: staffProfileSchema,
  permissions: z.record(z.string(), z.boolean()),
  /** This phone's sign-in, with its alert settings. */
  session: z.object({ id: z.string(), created_at: z.string(), expires_at: z.string(), push_enabled: z.boolean(), push_prefs: z.record(z.string(), z.boolean()) }),
})
export type StaffMeResponse = z.infer<typeof staffMeResponse>

export const staffDeviceSchema = z.object({
  id: z.string(),
  device_name: z.string().nullable(),
  platform: z.enum(PLATFORMS),
  app_version: z.string().nullable(),
  created_at: z.string(),
  last_used_at: z.string(),
  current: z.boolean(),
})
export const staffDevicesResponse = z.object({ devices: z.array(staffDeviceSchema) })
export type StaffDevicesResponse = z.infer<typeof staffDevicesResponse>

/** Kinds of staff alert a phone can turn off one by one. */
export const STAFF_PUSH_KINDS = ['booking', 'payment', 'payment_issue', 'enquiry', 'feedback'] as const

/**
 * push_token: the phone's Expo token; null clears it (alerts off in the phone's settings); leave it
 * out to keep the current one. prefs: false turns one kind of alert off (merged with the saved ones).
 */
export const pushTokenRequest = z.object({
  push_token: z.string().trim().min(1).max(200).nullable().optional(),
  enabled: z.boolean().optional(),
  prefs: z.partialRecord(z.enum(STAFF_PUSH_KINDS), z.boolean()).optional(),
})
export const pushTokenResponse = z.object({ push_token: z.string().nullable(), push_enabled: z.boolean(), prefs: z.record(z.string(), z.boolean()) })
export type PushTokenResponse = z.infer<typeof pushTokenResponse>
