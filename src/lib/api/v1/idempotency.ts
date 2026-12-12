import 'server-only'
import { and, eq } from 'drizzle-orm'
import { db, api_idempotency } from '@/lib/db'
import { isUniqueViolation } from '@/lib/db/errors'
import { ApiError } from './http'

/** How long a key is remembered. Apps retry within seconds; a day covers a phone that was offline. */
const KEY_TTL_MS = 86_400_000

type Claim = { state: 'claimed' } | { state: 'conflict' } | { state: 'in_progress' } | { state: 'replay'; status: number; response: string }
type Row = typeof api_idempotency.$inferSelect

/** What an existing claim means for a request with this body. */
function stateOf(row: Row, requestHash: string): Claim {
  if (row.request_hash !== requestHash) return { state: 'conflict' }
  if (row.status === null || row.response === null) return { state: 'in_progress' }
  return { state: 'replay', status: row.status, response: row.response }
}

/**
 * Claims (subject, key) for this request. The insert itself is the claim: the primary key lets only
 * one of several concurrent requests insert, and the others then see the winner's row.
 */
async function claimKey(subject: string, key: string, requestHash: string): Promise<Claim> {
  const where = and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key))
  const [row] = await db.select().from(api_idempotency).where(where)
  if (row && Date.parse(row.created_at) + KEY_TTL_MS < Date.now()) {
    // Only this stale row: a fresh claim made meanwhile by a concurrent request must stay.
    await db.delete(api_idempotency).where(and(where, eq(api_idempotency.created_at, row.created_at)))
  } else if (row) return stateOf(row, requestHash)
  try {
    await db.insert(api_idempotency).values({ subject, key, request_hash: requestHash })
    return { state: 'claimed' }
  } catch (e) {
    if (!isUniqueViolation(e)) throw e
    // A concurrent request with the same key claimed it first.
    const [winner] = await db.select().from(api_idempotency).where(where)
    return winner ? stateOf(winner, requestHash) : { state: 'in_progress' }
  }
}

/**
 * Runs `run` once per (subject, key). A retry with the same key and body gets the stored response;
 * the same key with a different body is refused (422), and a retry while the first request is
 * still running gets 409. Server errors (5xx) and thrown errors are not stored, so they can be retried.
 */
export async function idempotent(subject: string, key: string, requestHash: string, run: () => Promise<Response>): Promise<Response> {
  const claim = await claimKey(subject, key, requestHash)

  if (claim.state === 'conflict') throw new ApiError(422, 'idempotency_conflict', 'This request key was already used for a different request.')
  if (claim.state === 'in_progress') throw new ApiError(409, 'idempotency_in_progress', 'This request is still being processed. Try again in a moment.')
  if (claim.state === 'replay') {
    return new Response(claim.response, { status: claim.status, headers: { 'content-type': 'application/json', 'Idempotent-Replayed': 'true' } })
  }

  const release = async () => {
    await db.delete(api_idempotency).where(and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key)))
  }
  let res: Response
  try {
    res = await run()
  } catch (err) {
    await release()
    throw err
  }
  if (res.status >= 500) await release()
  else {
    await db
      .update(api_idempotency)
      .set({ status: res.status, response: await res.clone().text() })
      .where(and(eq(api_idempotency.subject, subject), eq(api_idempotency.key, key)))
  }
  return res
}
