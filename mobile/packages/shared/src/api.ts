import { HEADERS, type ApiErrorBody, type AppName, type Platform, type TokenPair } from '@keshderma/contract'

/**
 * The client both apps use to call /api/v1. It sends the app headers, keeps the tokens in the
 * store it is given (the phone's secure storage), refreshes the access token one request at a time
 * when it expires, and reports a sign-out when the server ends the session.
 */

/** An error answer from the API, or status 0 when the server could not be reached. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly requestId?: string,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }

  get isNetwork(): boolean {
    return this.status === 0
  }
}

export type StoredTokens = { access_token: string; access_expires_at: number; refresh_token: string; refresh_expires_at: string }

export type TokenStore = {
  load(): Promise<StoredTokens | null>
  save(tokens: StoredTokens | null): Promise<void>
}

export type ApiClientOptions = {
  /** Read on every request, so switching between live and staging takes effect at once. */
  baseUrl: () => string
  app: AppName
  appVersion: string
  platform: Platform
  installId: () => Promise<string>
  tokens: TokenStore
  /** The server ended the session (signed out elsewhere, deactivated, expired). */
  onSignedOut?: (code: string) => void
  fetch?: typeof fetch
}

type Query = Record<string, string | number | boolean | null | undefined>
export type RequestOptions = { body?: unknown; query?: Query; idempotencyKey?: string }
export type ApiResult<T, M = undefined> = { data: T; meta: M }

/** Signed-out answers that mean "sign in again" rather than "try again". */
const SESSION_OVER = new Set(['session_revoked', 'session_expired', 'unauthenticated', 'invalid_refresh', 'refresh_reused'])
/** Refresh this long before the access token expires, so a request never races the expiry. */
const EARLY_MS = 30_000

/** A key for one write the app may retry (Idempotency-Key). */
export function newIdempotencyKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`
}

export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetch ?? fetch
  let cached: StoredTokens | null | undefined
  let refreshing: Promise<StoredTokens | null> | null = null

  async function current(): Promise<StoredTokens | null> {
    if (cached === undefined) cached = await opts.tokens.load()
    return cached
  }

  async function setTokens(pair: TokenPair | null): Promise<void> {
    cached = pair
      ? {
          access_token: pair.access_token,
          access_expires_at: Date.now() + pair.access_expires_in * 1000 - EARLY_MS,
          refresh_token: pair.refresh_token,
          refresh_expires_at: pair.refresh_expires_at,
        }
      : null
    await opts.tokens.save(cached)
  }

  async function endSession(code: string): Promise<void> {
    if (cached === null) return
    await setTokens(null)
    opts.onSignedOut?.(code)
  }

  async function send<T, M>(method: string, path: string, o: RequestOptions & { token?: string }): Promise<ApiResult<T, M>> {
    const url = new URL(path, opts.baseUrl())
    for (const [k, v] of Object.entries(o.query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    const headers: Record<string, string> = {
      Accept: 'application/json',
      [HEADERS.app]: opts.app,
      [HEADERS.version]: opts.appVersion,
      [HEADERS.platform]: opts.platform,
      [HEADERS.installId]: await opts.installId(),
    }
    if (o.body !== undefined) headers['Content-Type'] = 'application/json'
    if (o.token) headers.Authorization = `Bearer ${o.token}`
    if (o.idempotencyKey) headers[HEADERS.idempotencyKey] = o.idempotencyKey

    let res: Response
    try {
      res = await doFetch(url.toString(), { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) })
    } catch {
      throw new ApiRequestError(0, 'network', 'No connection. Check your internet and try again.')
    }
    const json = (await res.json().catch(() => null)) as (ApiErrorBody & { data?: T; meta?: M }) | null
    if (!res.ok) {
      const e = json?.error
      // A web page rather than an API answer: this server has no app API (not deployed yet, or the wrong address).
      if (!e && res.status === 404) throw new ApiRequestError(404, 'no_app_api', 'The clinic’s server isn’t ready for the app yet. Please try again later.')
      throw new ApiRequestError(res.status, e?.code ?? `http_${res.status}`, e?.message ?? `Something went wrong (${res.status}).`, e?.fields, e?.request_id)
    }
    return { data: json?.data as T, meta: json?.meta as M }
  }

  /** One refresh at a time: concurrent requests wait for the same new token. */
  function refresh(): Promise<StoredTokens | null> {
    refreshing ??= (async () => {
      try {
        const t = await current()
        if (!t) return null
        const res = await send<{ tokens: TokenPair }, undefined>('POST', '/api/v1/auth/refresh', { body: { refresh_token: t.refresh_token } })
        await setTokens(res.data.tokens)
        return cached ?? null
      } catch (err) {
        // A network failure keeps the session; the server saying no ends it.
        if (err instanceof ApiRequestError && err.status === 401) await endSession(err.code)
        if (err instanceof ApiRequestError && err.isNetwork) throw err
        return null
      } finally {
        refreshing = null
      }
    })()
    return refreshing
  }

  async function request<T, M = undefined>(method: string, path: string, o: RequestOptions = {}): Promise<ApiResult<T, M>> {
    let t = await current()
    if (!t) throw new ApiRequestError(401, 'unauthenticated', 'Sign in to continue.')
    if (Date.now() >= t.access_expires_at) {
      t = await refresh()
      if (!t) throw new ApiRequestError(401, 'session_expired', 'Your session has ended. Sign in again.')
    }
    try {
      return await send<T, M>(method, path, { ...o, token: t.access_token })
    } catch (err) {
      if (!(err instanceof ApiRequestError) || err.status !== 401) throw err
      if (err.code === 'token_expired') {
        const next = await refresh()
        if (!next) throw err
        return send<T, M>(method, path, { ...o, token: next.access_token })
      }
      if (SESSION_OVER.has(err.code)) await endSession(err.code)
      throw err
    }
  }

  return {
    request,
    get: <T, M = undefined>(path: string, query?: Query) => request<T, M>('GET', path, { query }),
    post: <T>(path: string, body?: unknown, o: Omit<RequestOptions, 'body'> = {}) => request<T>('POST', path, { ...o, body: body ?? {} }),
    put: <T>(path: string, body: unknown) => request<T>('PUT', path, { body }),
    patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
    del: <T>(path: string) => request<T>('DELETE', path),
    /** Calls that need no session (sign-in, meta). */
    open: <T>(method: string, path: string, o: RequestOptions = {}) => send<T, undefined>(method, path, o),
    setTokens,
    hasSession: async () => Boolean(await current()),
    /** Signs this phone out on the server (best effort) and forgets the tokens. */
    async signOut(): Promise<void> {
      const t = await current()
      if (t) await send('POST', '/api/v1/auth/logout', { body: { refresh_token: t.refresh_token } }).catch(() => undefined)
      cached = null
      await opts.tokens.save(null)
    },
  }
}

export type ApiClient = ReturnType<typeof createApiClient>
