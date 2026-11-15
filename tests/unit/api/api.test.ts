import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { compareVersions } from '@/lib/api/v1/version'
import { ApiError, errorResponse, parse } from '@/lib/api/v1/http'
import { API_HANDLER } from '@/lib/api/v1/handler'
import { APP_NAMES, PLATFORMS, apiErrorSchema } from '@/lib/api/v1/contract/common'
import { STAFF_ROLES as CONTRACT_ROLES } from '@/lib/api/v1/contract/auth'
import * as staffContract from '@/lib/api/v1/contract/staff'
import * as schema from '@/lib/db/schema'
import { APP_NAMES as DB_APP_NAMES, APP_PLATFORMS, STAFF_ROLES } from '@/lib/db/schema'
import { APPOINTMENT_OPS } from '@/lib/booking/staff-ops'
import { MODERATION_OPS, TESTIMONIAL_STATUSES } from '@/lib/feedback/moderation'
import { METHODS as PAYMENT_METHODS, PROVIDERS } from '@/lib/payments/admin'

const V1 = path.resolve(import.meta.dirname, '../../../src/app/api/v1')
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? routeFiles(p) : e.name === 'route.ts' ? [p] : []
  })
}

describe('/api/v1 routes', () => {
  it('wraps every handler in withApi', async () => {
    const files = routeFiles(V1)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const mod = (await import(file)) as Record<string, unknown>
      const handlers = METHODS.filter((m) => m in mod)
      expect(handlers.length, file).toBeGreaterThan(0)
      for (const m of handlers) expect((mod[m] as Record<symbol, unknown>)[API_HANDLER], `${m} in ${path.relative(V1, file)}`).toBe(true)
    }
  })
})

describe('compareVersions', () => {
  it('compares dotted versions numerically', () => {
    expect(compareVersions('1.10.0', '1.9.2')).toBe(1)
    expect(compareVersions('1.2', '1.2.0')).toBe(0)
    expect(compareVersions('1.1.9', '1.2.0')).toBe(-1)
    expect(compareVersions('2.0.0-beta', '2.0.0')).toBe(0)
  })
})

describe('error envelope', () => {
  it('reports one message per invalid field', () => {
    const schema = z.object({ email: z.string().min(3), device: z.object({ install_id: z.string() }) })
    try {
      parse(schema, { email: 'a' })
      expect.unreachable()
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError)
      expect((err as ApiError).status).toBe(400)
      expect(Object.keys((err as ApiError).fields ?? {}).sort()).toEqual(['device', 'email'])
    }
  })

  it('matches the contract shape', async () => {
    const res = errorResponse(new ApiError(404, 'not_found', 'Device not found.'), 'req-1')
    expect(res.status).toBe(404)
    const body = apiErrorSchema.parse(await res.json())
    expect(body.error).toEqual({ code: 'not_found', message: 'Device not found.', request_id: 'req-1' })
  })
})

describe('contract enums', () => {
  // The contract can't import the schema (it is copied into the apps), so keep the lists equal here.
  it('match the database schema', () => {
    expect([...CONTRACT_ROLES]).toEqual([...STAFF_ROLES])
    expect([...APP_NAMES]).toEqual([...DB_APP_NAMES])
    expect([...PLATFORMS]).toEqual([...APP_PLATFORMS])
    for (const name of ['APPOINTMENT_STATUSES', 'APPOINTMENT_SOURCES', 'CONSULT_MODES', 'PAYMENT_STATUSES', 'ENQUIRY_STATUSES', 'NOTIFICATION_CHANNELS', 'NOTIFICATION_STATUSES'] as const) {
      expect([...staffContract[name]], name).toEqual([...schema[name]])
    }
    expect([...staffContract.APPOINTMENT_OPS]).toEqual([...APPOINTMENT_OPS])
    expect([...staffContract.MODERATION_OPS]).toEqual([...MODERATION_OPS])
    expect([...staffContract.TESTIMONIAL_STATUSES]).toEqual([...TESTIMONIAL_STATUSES])
    expect([...staffContract.PAYMENT_METHODS]).toEqual([...PAYMENT_METHODS])
    expect([...staffContract.PAYMENT_PROVIDERS]).toEqual([...PROVIDERS])
  })
})
