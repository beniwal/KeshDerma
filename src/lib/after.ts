import 'server-only'
import { after } from 'next/server'

/**
 * Run side effects (messages, calendar, push) after the response is sent, so a slow provider never
 * delays the patient or the front desk. Outside a request (scripts, tests) it runs immediately in
 * the background. Errors are logged, never thrown.
 */
export function runAfter(label: string, fn: () => Promise<unknown>): void {
  const job = async () => {
    try {
      await fn()
    } catch (err) {
      console.error(`[after] ${label} failed`, err instanceof Error ? err.message : err)
    }
  }
  try {
    after(job)
  } catch {
    void job()
  }
}
