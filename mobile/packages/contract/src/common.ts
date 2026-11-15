// Copied from src/lib/api/v1/contract by scripts/sync-contract.mjs. Edit the original, then run pnpm contract:sync.
import { z } from 'zod'

/**
 * The /api/v1 contract shared with the mobile apps: request and response shapes, header names and
 * error codes. Files in this folder import only zod and each other (lint enforces it), because the
 * apps use them as they are.
 *
 * Conventions: success bodies are `{ data }`, errors are `{ error: { code, message, fields?,
 * request_id } }`. Money is in paise, timestamps are UTC ISO strings. Changes must be additive:
 * published app versions keep calling this API for months.
 */
export const API_VERSION = 1

export const APP_NAMES = ['admin', 'patient'] as const
export const PLATFORMS = ['ios', 'android', 'other'] as const
export type AppName = (typeof APP_NAMES)[number]
export type Platform = (typeof PLATFORMS)[number]

/** Headers every app request sends. Requests below the minimum version get 426 upgrade_required. */
export const HEADERS = {
  app: 'X-App-Name',
  version: 'X-App-Version',
  platform: 'X-Platform',
  installId: 'X-Install-Id',
  idempotencyKey: 'Idempotency-Key',
  requestId: 'X-Request-Id',
} as const

export const ERROR_CODES = [
  'validation_failed',
  'invalid_json',
  'unauthenticated',
  'token_expired',
  'session_revoked',
  'session_expired',
  'invalid_refresh',
  'refresh_reused',
  'invalid_credentials',
  'no_access',
  'mfa_required',
  'mfa_ticket_invalid',
  'mfa_not_started',
  'already_enrolled',
  'invalid_code',
  'forbidden',
  'not_found',
  'conflict',
  'slot_taken',
  'unprocessable',
  'rate_limited',
  'unsupported_number',
  'otp_unavailable',
  'code_expired',
  'registration_invalid',
  'too_late',
  'upgrade_required',
  'idempotency_key_required',
  'idempotency_conflict',
  'idempotency_in_progress',
  'internal_error',
] as const
export type ApiErrorCode = (typeof ERROR_CODES)[number]

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
    request_id: z.string(),
  }),
})
export type ApiErrorBody = z.infer<typeof apiErrorSchema>

/** The app install signing in. install_id is a random id the app creates once and keeps. */
export const deviceSchema = z.object({
  install_id: z.string().trim().min(8).max(128),
  name: z.string().trim().max(80).optional(),
  platform: z.enum(PLATFORMS),
})
export type Device = z.infer<typeof deviceSchema>

export const metaSchema = z.object({
  api_version: z.number(),
  min_app_versions: z.object({ admin: z.string().nullable(), patient: z.string().nullable() }),
  clinic: z.object({ name: z.string() }),
  payments: z.object({ razorpay_key_id: z.string().nullable() }),
})
export type Meta = z.infer<typeof metaSchema>
