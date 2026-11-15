import 'server-only'
import { randomUUID } from 'node:crypto'
import type { LoadedStaff, Permission } from '@/lib/auth/staff-core'
import type { AppSession } from '@/lib/auth/app-sessions'
import { clientIpFrom } from '@/lib/security/guard'
import { sha256 } from '@/lib/security/tokens'
import { APP_NAMES, HEADERS, type AppName } from './contract/common'
import { authenticatePatient, authenticateStaff, type PatientRow } from './auth'
import { ApiError, errorResponse } from './http'
import { idempotent } from './idempotency'
import { isBelowMinimum } from './version'

/** Marks every /api/v1 handler, so a test can check that no route skips withApi. */
export const API_HANDLER = Symbol.for('keshderma.api.v1')

export type ClientInfo = { app: AppName | null; version: string | null; platform: string | null; installId: string | null; ip: string }

type BaseCtx<P> = { req: Request; params: P; body: unknown; client: ClientInfo; requestId: string }
export type StaffCtx<P> = BaseCtx<P> & { staff: LoadedStaff; session: AppSession }
export type PatientCtx<P> = BaseCtx<P> & { patient: PatientRow; session: AppSession }

type RouteContext<P> = { params: Promise<P> }
export type ApiRouteHandler<P> = ((req: Request, ctx: RouteContext<P>) => Promise<Response>) & { [API_HANDLER]: true }

type Options = { auth: 'none' } | { auth: 'staff'; permission?: Permission; idempotent?: boolean } | { auth: 'patient'; idempotent?: boolean }

function clientInfo(h: Headers): ClientInfo {
  const app = h.get(HEADERS.app)
  return {
    app: (APP_NAMES as readonly string[]).includes(app ?? '') ? (app as AppName) : null,
    version: h.get(HEADERS.version)?.slice(0, 32) || null,
    platform: h.get(HEADERS.platform)?.slice(0, 16) || null,
    installId: h.get(HEADERS.installId)?.slice(0, 128) || null,
    ip: clientIpFrom(h),
  }
}

function parseJson(raw: string): unknown {
  if (!raw) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    throw new ApiError(400, 'invalid_json', 'The request body is not valid JSON.')
  }
}

/**
 * Wraps every /api/v1 route handler:
 * - reads the request headers first, which also keeps GET handlers dynamic (Cache Components
 *   would otherwise prerender a GET that never touches the request);
 * - refuses app versions below the minimum (426);
 * - authenticates the Bearer token and checks the permission;
 * - applies the Idempotency-Key for writes that must not happen twice;
 * - turns ApiError into the JSON error body, and anything else into a logged 500.
 */
export function withApi<P = Record<string, string>>(opts: { auth: 'none' }, fn: (ctx: BaseCtx<P>) => Promise<Response>): ApiRouteHandler<P>
export function withApi<P = Record<string, string>>(
  opts: { auth: 'staff'; permission?: Permission; idempotent?: boolean },
  fn: (ctx: StaffCtx<P>) => Promise<Response>,
): ApiRouteHandler<P>
export function withApi<P = Record<string, string>>(opts: { auth: 'patient'; idempotent?: boolean }, fn: (ctx: PatientCtx<P>) => Promise<Response>): ApiRouteHandler<P>
export function withApi<P>(
  opts: Options,
  fn: ((ctx: BaseCtx<P>) => Promise<Response>) | ((ctx: StaffCtx<P>) => Promise<Response>) | ((ctx: PatientCtx<P>) => Promise<Response>),
): ApiRouteHandler<P> {
  const handler = async (req: Request, ctx: RouteContext<P>): Promise<Response> => {
    const started = Date.now()
    const requestId = randomUUID()
    const client = clientInfo(req.headers)
    let res: Response
    try {
      if (client.app && client.version && isBelowMinimum(client.app, client.version)) {
        throw new ApiError(426, 'upgrade_required', 'A newer version of the app is required. Please update it to continue.')
      }
      const params = ((await ctx?.params) ?? {}) as P
      const raw = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text()
      const base: BaseCtx<P> = { req, params, body: parseJson(raw), client, requestId }

      if (opts.auth === 'none') {
        res = await (fn as (ctx: BaseCtx<P>) => Promise<Response>)(base)
      } else {
        let subject: string
        let run: () => Promise<Response>
        if (opts.auth === 'staff') {
          const { staff, session } = await authenticateStaff(req.headers, opts.permission, client.version)
          subject = `staff:${staff.id}`
          run = () => (fn as (ctx: StaffCtx<P>) => Promise<Response>)({ ...base, staff, session })
        } else {
          const { patient, session } = await authenticatePatient(req.headers, client.version)
          subject = `patient:${patient.id}`
          run = () => (fn as (ctx: PatientCtx<P>) => Promise<Response>)({ ...base, patient, session })
        }
        if (opts.idempotent) {
          const key = req.headers.get(HEADERS.idempotencyKey)
          if (!key || key.length > 200) throw new ApiError(400, 'idempotency_key_required', `Send an ${HEADERS.idempotencyKey} header with this request.`)
          const requestHash = sha256(`${req.method} ${new URL(req.url).pathname}\n${raw}`)
          res = await idempotent(subject, key, requestHash, run)
        } else {
          res = await run()
        }
      }
    } catch (err) {
      if (err instanceof ApiError) res = errorResponse(err, requestId)
      else {
        console.error(`[api] ${req.method} ${new URL(req.url).pathname} failed (${requestId})`, err)
        res = errorResponse(new ApiError(500, 'internal_error', 'Something went wrong. Please try again.'), requestId)
      }
    }
    res.headers.set(HEADERS.requestId, requestId)
    res.headers.set('Cache-Control', 'no-store')
    // One line per request, without bodies or personal data.
    if (process.env.NODE_ENV !== 'test') {
      console.info(`[api] ${req.method} ${new URL(req.url).pathname} ${res.status} ${Date.now() - started}ms ${client.app ?? '-'}@${client.version ?? '-'} ${requestId}`)
    }
    return res
  }
  return Object.assign(handler, { [API_HANDLER]: true as const })
}
