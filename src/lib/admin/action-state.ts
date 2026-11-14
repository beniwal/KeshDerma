import type { z } from 'zod'

/**
 * Standard return shape for admin server actions used with `useActionState`.
 * `ok` with a `message` renders a success notice; `error` and `fieldErrors` render inline errors.
 */
export type ActionState = {
  ok?: boolean
  message?: string
  error?: string
  fieldErrors?: Record<string, string>
  /** Monotonic value so the UI can react to repeated successes (e.g. reset a form). */
  at?: number
}

export const initialActionState: ActionState = {}

export function success(message?: string): ActionState {
  return { ok: true, message, at: Date.now() }
}

export function failure(error: string, fieldErrors?: Record<string, string>): ActionState {
  return { ok: false, error, fieldErrors, at: Date.now() }
}

/** Convert a zod error into field errors keyed by the first path segment. */
export function zodFailure(err: z.ZodError, message = 'Please correct the highlighted fields.'): ActionState {
  const fieldErrors: Record<string, string> = {}
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_'
    if (!fieldErrors[key]) fieldErrors[key] = issue.message
  }
  return failure(message, fieldErrors)
}

/** Read a FormData checkbox. */
export function bool(fd: FormData, name: string): boolean {
  const v = fd.get(name)
  return v === 'on' || v === 'true' || v === '1'
}

/** Read a trimmed string (empty string when missing). */
export function str(fd: FormData, name: string): string {
  const v = fd.get(name)
  return typeof v === 'string' ? v.trim() : ''
}
