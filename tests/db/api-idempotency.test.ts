/**
 * Idempotency-Key handling for app writes (bookings, payments) that must not happen twice when the
 * app retries after a dropped connection.
 */
import { describe, expect, it } from 'vitest'
import { idempotent } from '@/lib/api/v1/idempotency'
import { ApiError, ok } from '@/lib/api/v1/http'
import { withApi } from '@/lib/api/v1/handler'
import { POST as login } from '@/app/api/v1/staff/auth/login/route'
import { addStaff, setupAppDb, TEST_PASSWORD } from '../support/app-db'
import { call, device } from '../support/api'

await setupAppDb()

function counter() {
  let runs = 0
  return {
    get runs() {
      return runs
    },
    run: async (status = 201) => {
      runs++
      return ok({ run: runs }, status)
    },
  }
}

describe('idempotent()', () => {
  it('runs once and replays the stored response for a retry', async () => {
    const c = counter()
    const first = await idempotent('staff:a', 'key-1', 'hash-1', () => c.run())
    const second = await idempotent('staff:a', 'key-1', 'hash-1', () => c.run())
    expect(c.runs).toBe(1)
    expect(second.status).toBe(201)
    expect(await second.json()).toEqual(await first.json())
    expect(second.headers.get('idempotent-replayed')).toBe('true')
  })

  it('keeps keys apart per subject', async () => {
    const c = counter()
    await idempotent('staff:a', 'shared', 'h', () => c.run())
    await idempotent('staff:b', 'shared', 'h', () => c.run())
    expect(c.runs).toBe(2)
  })

  it('refuses the same key with a different request', async () => {
    const c = counter()
    await idempotent('staff:a', 'key-2', 'hash-1', () => c.run())
    const err = await idempotent('staff:a', 'key-2', 'hash-2', () => c.run()).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(422)
  })

  it('answers 409 while the first request is still running', async () => {
    let finish!: () => void
    let started!: () => void
    const running = new Promise<void>((resolve) => (started = resolve))
    const slow = idempotent('staff:a', 'key-3', 'h', () => {
      started()
      return new Promise<Response>((resolve) => (finish = () => resolve(ok({ done: true }))))
    })
    await running // the claim is stored before the handler runs
    const err = await idempotent('staff:a', 'key-3', 'h', async () => ok({})).catch((e) => e)
    expect((err as ApiError).status).toBe(409)
    finish()
    expect((await slow).status).toBe(200)
  })

  it('does not store server errors or thrown errors, so they can be retried', async () => {
    const c = counter()
    expect((await idempotent('staff:a', 'key-4', 'h', () => c.run(500))).status).toBe(500)
    await expect(idempotent('staff:a', 'key-4', 'h', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect((await idempotent('staff:a', 'key-4', 'h', () => c.run())).status).toBe(201)
    expect(c.runs).toBe(2)
  })
})

describe('withApi({ idempotent: true })', () => {
  it('requires the header, and replays a retried request', async () => {
    await addStaff('idem@test.local', 'reception')
    const signedIn = await call(login, 'POST', '/api/v1/staff/auth/login', { body: { email: 'idem@test.local', password: TEST_PASSWORD, device: device() } })
    const token = signedIn.data.tokens.access_token
    let runs = 0
    const create = withApi({ auth: 'staff', idempotent: true }, async () => ok({ run: ++runs }, 201))

    const missing = await call(create, 'POST', '/api/v1/test', { token, body: { a: 1 } })
    expect(missing.status).toBe(400)
    expect(missing.error?.code).toBe('idempotency_key_required')

    const headers = { 'Idempotency-Key': 'retry-me' }
    const first = await call(create, 'POST', '/api/v1/test', { token, body: { a: 1 }, headers })
    const retry = await call(create, 'POST', '/api/v1/test', { token, body: { a: 1 }, headers })
    expect(first.status).toBe(201)
    expect(retry.data).toEqual({ run: 1 })
    expect(retry.headers.get('x-request-id')).not.toBe(first.headers.get('x-request-id'))

    const changed = await call(create, 'POST', '/api/v1/test', { token, body: { a: 2 }, headers })
    expect(changed.status).toBe(422)
    expect(changed.error?.code).toBe('idempotency_conflict')
    expect(runs).toBe(1)
  })
})
