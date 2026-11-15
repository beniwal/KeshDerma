import 'server-only'
import type { z } from 'zod'
import type { ApiErrorBody, ApiErrorCode } from './contract/common'

/** An error the API reports to the app as `{ error: { code, message, … } }` with this status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
    readonly headers?: Record<string, string>,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/** A success response: `{ data }`. */
export function ok<T>(data: T, status = 200): Response {
  return Response.json({ data }, { status })
}

/** A page of a list: `{ data: items, meta: { page, page_size, total, … } }`. */
export function okPage<T, M extends { page: number; page_size: number; total: number }>(items: T[], meta: M): Response {
  return Response.json({ data: items, meta })
}

/** The query string as an object, for parse() (repeated keys keep the last value). */
export function queryOf(req: Request): Record<string, string> {
  return Object.fromEntries(new URL(req.url).searchParams)
}

export function errorResponse(err: ApiError, requestId: string): Response {
  const body: ApiErrorBody = {
    error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}), request_id: requestId },
  }
  return Response.json(body, { status: err.status, headers: err.headers })
}

/** Validates input against a contract schema; 400 with one message per field otherwise. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_'
    fields[key] ??= issue.message
  }
  throw new ApiError(400, 'validation_failed', 'Check the highlighted fields.', fields)
}
