import 'server-only'
import { and, eq } from 'drizzle-orm'
import { db, api_idempotency } from '@/lib/db'
import { ApiError } from './http'

/** How long a key is remembered. Apps retry within seconds; a day covers a phone that was offline. */
const KEY_TTL_MS = 86_400_000

type Claim = { state: 'claimed' } | { state: 'conflict' } | { state: 'in_progress' } | { state: 'replay'; status: number; response: string }

/**
 * Runs `run` once per (subject, key). A retry with the same key and body gets the stored response;
 * the same key with a different body is refused (422), and a retry while the first request is
 * still running gets 409. Server errors (5xx) and thrown errors are not stored, so they can be retried.
 */
export async function idempotent(subject: string, key: string, requestHash: string, run: () => Promise<Response>): Promise<Response> {
  const claim = db.transaction(
    (tx): Claim => {
      const where = and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key))
      const row = tx.select().from(api_idempotency).where(where).get()
      if (row && Date.parse(row.created_at) + KEY_TTL_MS < Date.now()) tx.delete(api_idempotency).where(where).run()
      else if (row) {
        if (row.request_hash !== requestHash) return { state: 'conflict' }
        if (row.status === null || row.response === null) return { state: 'in_progress' }
        return { state: 'replay', status: row.status, response: row.response }
      }
      tx.insert(api_idempotency).values({ subject, key, request_hash: requestHash }).run()
      return { state: 'claimed' }
    },
    { behavior: 'immediate' },
  )

  if (claim.state === 'conflict') throw new ApiError(422, 'idempotency_conflict', 'This request key was already used for a different request.')
  if (claim.state === 'in_progress') throw new ApiError(409, 'idempotency_in_progress', 'This request is still being processed. Try again in a moment.')
  if (claim.state === 'replay') {
    return new Response(claim.response, { status: claim.status, headers: { 'content-type': 'application/json', 'Idempotent-Replayed': 'true' } })
  }

  const release = () => db.delete(api_idempotency).where(and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key))).run()
  let res: Response
  try {
    res = await run()
  } catch (err) {
    release()
    throw err
  }
  if (res.status >= 500) release()
  else {
    db.update(api_idempotency)
      .set({ status: res.status, response: await res.clone().text() })
      .where(and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key)))
      .run()
  }
  return res
}
