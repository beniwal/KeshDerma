import { z } from 'zod'
import { normalizePhone } from '@/lib/phone'

/**
 * Validation for the public call-back / enquiry form. Pure (no I/O) so it runs in the server
 * action and in unit tests. Errors are returned as codes; the action maps them to localized text.
 */
export const ENQUIRY_CONCERNS = ['hair', 'skin', 'both', 'other'] as const
export const ENQUIRY_TIMES = ['morning', 'afternoon', 'evening', 'anytime'] as const

export type EnquiryConcern = (typeof ENQUIRY_CONCERNS)[number]
export type EnquiryTime = (typeof ENQUIRY_TIMES)[number]
export type EnquiryField = 'name' | 'phone' | 'concern' | 'preferredTime' | 'message' | 'consent'
export type EnquiryErrorCode = 'required' | 'invalidPhone' | 'consentRequired' | 'tooLong'

export const ENQUIRY_LIMITS = { name: 80, message: 1000, source: 200 } as const

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'required')
    .max(ENQUIRY_LIMITS.name, 'tooLong'),
  phone: z
    .string()
    .trim()
    .min(1, 'required')
    .transform((v, ctx) => {
      const e164 = normalizePhone(v)
      if (!e164) {
        ctx.addIssue({ code: 'custom', message: 'invalidPhone' })
        return z.NEVER
      }
      return e164
    }),
  concern: z.enum(ENQUIRY_CONCERNS, { error: 'required' }),
  preferredTime: z.enum(ENQUIRY_TIMES, { error: 'required' }).default('anytime'),
  message: z
    .string()
    .trim()
    .max(ENQUIRY_LIMITS.message, 'tooLong')
    .transform((v) => (v ? v : null)),
  consent: z.literal(true, { error: 'consentRequired' }),
})

export type EnquiryInput = z.infer<typeof schema>

export type EnquiryParseResult =
  | { ok: true; data: EnquiryInput }
  | { ok: false; errors: Partial<Record<EnquiryField, EnquiryErrorCode>> }

/** Read the form fields (FormData or a plain object) and validate them. */
export function parseEnquiry(input: FormData | Record<string, unknown>): EnquiryParseResult {
  const get = (k: string): unknown => (input instanceof FormData ? input.get(k) : input[k])
  const s = (k: string) => {
    const v = get(k)
    return typeof v === 'string' ? v : ''
  }
  const consentRaw = get('consent')
  const parsed = schema.safeParse({
    name: s('name'),
    phone: s('phone'),
    concern: s('concern') || undefined,
    preferredTime: s('preferredTime') || undefined,
    message: s('message'),
    consent: consentRaw === true || consentRaw === 'on' || consentRaw === 'true',
  })
  if (parsed.success) return { ok: true, data: parsed.data }
  const errors: Partial<Record<EnquiryField, EnquiryErrorCode>> = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as EnquiryField | undefined
    if (!field || errors[field]) continue
    const code = issue.message as EnquiryErrorCode
    errors[field] = (['required', 'invalidPhone', 'consentRequired', 'tooLong'] as const).includes(code) ? code : 'required'
  }
  return { ok: false, errors }
}

/** A same-site path like "/contact" (without locale), or null. Used to record where an enquiry came from. */
export function cleanSourcePage(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (!v.startsWith('/') || v.startsWith('//') || v.length > ENQUIRY_LIMITS.source) return null
  return /^[\w\-/.~%]*$/.test(v) ? v : null
}

/** Single-line text safe for a WhatsApp template parameter (no newlines, tabs or long space runs). */
export function oneLine(text: string, max = 300): string {
  const flat = text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}
