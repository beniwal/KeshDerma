import { describe, expect, it, vi } from 'vitest'
import { ApiRequestError, createApiClient, type StoredTokens } from '../src/api'

type Handler = (url: URL, init: RequestInit) => { status: number; body: unknown } | Promise<{ status: number; body: unknown }>

function setup(handler: Handler, initial: StoredTokens | null = null) {
  let stored = initial
  const onSignedOut = vi.fn()
  const calls: { url: URL; init: RequestInit }[] = []
  const client = createApiClient({
    baseUrl: () => 'https://clinic.test',
    app: 'admin',
    appVersion: '1.0.0',
    platform: 'ios',
    installId: async () => 'install-1',
    tokens: { load: async () => stored, save: async (t) => void (stored = t) },
    onSignedOut,
    fetch: (async (input: string, init: RequestInit) => {
      const url = new URL(input)
      calls.push({ url, init })
      const { status, body } = await handler(url, init)
      // A string body stands for a web page (HTML), as a server without the API answers.
      if (typeof body === 'string') return new Response(body, { status, headers: { 'content-type': 'text/html' } })
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch,
  })
  return { client, calls, onSignedOut, stored: () => stored }
}

const tokens = (access: string, refresh: string, expiresInMs = 600_000): StoredTokens => ({
  access_token: access,
  access_expires_at: Date.now() + expiresInMs,
  refresh_token: refresh,
  refresh_expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
})
const pair = (access: string, refresh: string) => ({ token_type: 'Bearer', access_token: access, access_expires_in: 900, refresh_token: refresh, refresh_expires_at: '2030-01-01T00:00:00.000Z' })
const authOf = (init: RequestInit) => (init.headers as Record<string, string>).Authorization

describe('createApiClient', () => {
  it('says the server is not ready when it answers with a web page instead of the API', async () => {
    const { client } = setup(() => ({ status: 404, body: '<!DOCTYPE html><html>Not found</html>' }))
    const err = await client.open('POST', '/api/v1/staff/auth/login', { body: {} }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiRequestError)
    expect(err).toMatchObject({ status: 404, code: 'no_app_api' })
  })

  it('sends the app headers, the token and the query, and returns data and meta', async () => {
    const { client, calls } = setup(() => ({ status: 200, body: { data: [1, 2], meta: { page: 2 } } }), tokens('a1', 'r1'))
    const res = await client.get<number[], { page: number }>('/api/v1/staff/patients', { q: 'asha', page: 2, empty: '' })
    expect(res).toEqual({ data: [1, 2], meta: { page: 2 } })
    const h = calls[0].init.headers as Record<string, string>
    expect(h).toMatchObject({ 'X-App-Name': 'admin', 'X-App-Version': '1.0.0', 'X-Platform': 'ios', 'X-Install-Id': 'install-1', Authorization: 'Bearer a1' })
    expect(calls[0].url.search).toBe('?q=asha&page=2')
  })

  it('refreshes once when several requests find the token expired, then retries them', async () => {
    let refreshes = 0
    const { client, stored } = setup(async (url, init) => {
      if (url.pathname === '/api/v1/auth/refresh') {
        refreshes++
        await new Promise((r) => setTimeout(r, 5))
        return { status: 200, body: { data: { tokens: pair('a2', 'r2') } } }
      }
      return authOf(init) === 'Bearer a2' ? { status: 200, body: { data: 'ok' } } : { status: 401, body: { error: { code: 'token_expired', message: 'x', request_id: '1' } } }
    }, tokens('a1', 'r1'))
    const results = await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')])
    expect(results.map((r) => r.data)).toEqual(['ok', 'ok', 'ok'])
    expect(refreshes).toBe(1)
    expect(stored()?.refresh_token).toBe('r2')
  })

  it('refreshes before sending when the stored token is already past its expiry', async () => {
    const { client, calls } = setup((url) => (url.pathname === '/api/v1/auth/refresh' ? { status: 200, body: { data: { tokens: pair('a2', 'r2') } } } : { status: 200, body: { data: 'ok' } }), tokens('a1', 'r1', -1))
    await client.get('/a')
    expect(calls.map((c) => c.url.pathname)).toEqual(['/api/v1/auth/refresh', '/a'])
    expect(authOf(calls[1].init)).toBe('Bearer a2')
  })

  it('signs out when the server ends the session', async () => {
    const { client, onSignedOut, stored } = setup(() => ({ status: 401, body: { error: { code: 'session_revoked', message: 'Signed out', request_id: '1' } } }), tokens('a1', 'r1'))
    await expect(client.get('/a')).rejects.toMatchObject({ status: 401, code: 'session_revoked' })
    expect(onSignedOut).toHaveBeenCalledWith('session_revoked')
    expect(stored()).toBeNull()
  })

  it('signs out when the refresh token is refused', async () => {
    const { client, onSignedOut, stored } = setup((url) =>
      url.pathname === '/api/v1/auth/refresh'
        ? { status: 401, body: { error: { code: 'refresh_reused', message: 'x', request_id: '1' } } }
        : { status: 401, body: { error: { code: 'token_expired', message: 'x', request_id: '1' } } },
    tokens('a1', 'r1'))
    await expect(client.get('/a')).rejects.toBeInstanceOf(ApiRequestError)
    expect(onSignedOut).toHaveBeenCalledWith('refresh_reused')
    expect(stored()).toBeNull()
  })

  it('keeps the session when the phone is offline', async () => {
    const offline = createApiClient({
      baseUrl: () => 'https://clinic.test',
      app: 'admin',
      appVersion: '1.0.0',
      platform: 'android',
      installId: async () => 'i',
      tokens: { load: async () => tokens('a1', 'r1', -1), save: async () => undefined },
      fetch: (async () => Promise.reject(new TypeError('Network request failed'))) as typeof fetch,
    })
    const err = await offline.get('/a').catch((e) => e)
    expect(err).toBeInstanceOf(ApiRequestError)
    expect((err as ApiRequestError).isNetwork).toBe(true)
    expect(await offline.hasSession()).toBe(true)
  })

  it('reports field errors and sends the Idempotency-Key', async () => {
    const { client, calls } = setup(() => ({ status: 400, body: { error: { code: 'validation_failed', message: 'Check', fields: { phone: 'Invalid' }, request_id: 'r' } } }), tokens('a1', 'r1'))
    const err = await client.post('/api/v1/staff/appointments', { phone: 'x' }, { idempotencyKey: 'k1' }).catch((e) => e)
    expect(err).toMatchObject({ status: 400, code: 'validation_failed', fields: { phone: 'Invalid' }, requestId: 'r' })
    expect((calls[0].init.headers as Record<string, string>)['Idempotency-Key']).toBe('k1')
  })

  it('refuses to call signed-in endpoints without a session', async () => {
    const { client, calls } = setup(() => ({ status: 200, body: { data: null } }))
    await expect(client.get('/a')).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(calls).toHaveLength(0)
  })
})
