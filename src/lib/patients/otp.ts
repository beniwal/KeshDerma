import 'server-only'
import { randomInt, randomUUID } from 'node:crypto'
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm'
import { db, otp_challenges } from '@/lib/db'
import { affectedRows } from '@/lib/db/mysql'
import { iso } from '@/lib/db/time'
import { withTx } from '@/lib/db/tx'
import { env } from '@/lib/env'
import { hmacHex, safeEqual } from '@/lib/security/tokens'
import { rateLimit } from '@/lib/security/guard'
import { sendOtpSms } from '@/lib/notify/sms'
import { isAppReviewPhone } from './review'

/**
 * Patient sign-in codes. A 6-digit code goes by SMS to an Indian mobile number; it works once,
 * for 10 minutes, with at most 5 tries. Sending is rate limited per number, IP and app install,
 * and capped per day for the whole clinic, because every SMS costs money and SMS-pumping fraud
 * targets exactly this kind of form.
 */
const CODE_TTL_MS = 10 * 60_000
const MAX_ATTEMPTS = 5

export type OtpRequestResult =
  | { ok: true; expiresIn: number; resendAfter: number }
  | { ok: false; code: 'unsupported_number' | 'rate_limited' | 'otp_unavailable'; retryAfter?: number }

export type OtpVerifyResult = { ok: true } | { ok: false; code: 'invalid_code' | 'code_expired' | 'rate_limited' }

const codeHash = (challengeId: string, code: string) => hmacHex(env.tokenSecret, `otp:${challengeId}:${code}`)

/** Sends a new code (the previous one stops working). `phone` is E.164. */
export async function requestOtp(phone: string, ctx: { ip: string; installId: string | null }): Promise<OtpRequestResult> {
  if (!/^\+91[6-9]\d{9}$/.test(phone)) return { ok: false, code: 'unsupported_number' }

  const review = isAppReviewPhone(phone)
  if (!review) {
    const limits: [string, string, number, number][] = [
      ['otp-send-30s', phone, 1, 30],
      ['otp-send-hour', phone, 5, 3600],
      ['otp-send-day', phone, 10, 86_400],
      ['otp-send-ip', ctx.ip, 20, 3600],
      ...(ctx.installId ? ([['otp-send-install', ctx.installId, 10, 3600]] as [string, string, number, number][]) : []),
    ]
    for (const [bucket, identity, max, window] of limits) {
      if (!(await rateLimit(bucket, identity, max, window))) return { ok: false, code: 'rate_limited', retryAfter: window }
    }
    if (!(await rateLimit('otp-send-global', 'all', env.sms.dailyCap, 86_400))) {
      console.error(`[otp] Daily SMS cap (${env.sms.dailyCap}) reached; patient sign-in is paused until the window resets.`)
      return { ok: false, code: 'otp_unavailable' }
    }
  }

  const id = randomUUID()
  const code = review ? env.appReview.otp! : String(randomInt(0, 1_000_000)).padStart(6, '0')
  const now = Date.now()
  await withTx(db, async (tx) => {
    // Only the newest code counts.
    await tx.update(otp_challenges).set({ consumed_at: iso(now) }).where(and(eq(otp_challenges.phone, phone), isNull(otp_challenges.consumed_at)))
    await tx
      .insert(otp_challenges)
      .values({ id, phone, code_hash: codeHash(id, code), expires_at: iso(now + CODE_TTL_MS), install_id: ctx.installId, created_at: iso(now) })
  })

  if (!review) {
    const sent = await sendOtpSms(phone, code)
    if (sent === 'unavailable' || sent === 'failed') {
      await db.delete(otp_challenges).where(eq(otp_challenges.id, id))
      return { ok: false, code: 'otp_unavailable' }
    }
  }
  return { ok: true, expiresIn: CODE_TTL_MS / 1000, resendAfter: 30 }
}

/** Checks a code for the number; on success the code is used up. */
export async function verifyOtp(phone: string, code: string, ctx: { ip: string }): Promise<OtpVerifyResult> {
  if (!(await rateLimit('otp-verify-phone', phone, 10, 3600)) || !(await rateLimit('otp-verify-ip', ctx.ip, 30, 3600))) {
    return { ok: false, code: 'rate_limited' }
  }
  const now = iso()
  const [challenge] = await db
    .select()
    .from(otp_challenges)
    .where(and(eq(otp_challenges.phone, phone), isNull(otp_challenges.consumed_at)))
    .orderBy(desc(otp_challenges.created_at))
    .limit(1)
  if (!challenge || challenge.expires_at <= now) return { ok: false, code: 'code_expired' }

  // Count the attempt first (atomically), so parallel guesses can't exceed the limit.
  const counted = affectedRows(
    await db
      .update(otp_challenges)
      .set({ attempts: sql`${otp_challenges.attempts} + 1` })
      .where(and(eq(otp_challenges.id, challenge.id), lt(otp_challenges.attempts, MAX_ATTEMPTS), isNull(otp_challenges.consumed_at))),
  )
  if (counted === 0) return { ok: false, code: 'code_expired' }
  if (!/^\d{6}$/.test(code) || !safeEqual(codeHash(challenge.id, code), challenge.code_hash)) return { ok: false, code: 'invalid_code' }

  // Single-use: of two concurrent correct guesses, only the one whose update matched signs in.
  const used = affectedRows(
    await db
      .update(otp_challenges)
      .set({ consumed_at: now })
      .where(and(eq(otp_challenges.id, challenge.id), isNull(otp_challenges.consumed_at))),
  )
  return used === 1 ? { ok: true } : { ok: false, code: 'code_expired' }
}

/** Removes codes older than a day (called by the daily maintenance job). */
export async function purgeOldOtps(now = Date.now()): Promise<number> {
  return affectedRows(await db.delete(otp_challenges).where(lt(otp_challenges.created_at, iso(now - 86_400_000))))
}
