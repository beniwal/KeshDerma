import 'server-only'
import { env } from '@/lib/env'
import type { AppName } from './contract/common'

/** Compares dotted versions numerically ("1.10.0" > "1.9.2"). Missing or non-numeric parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.')
  const pb = b.split('.')
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (parseInt(pa[i] ?? '0', 10) || 0) - (parseInt(pb[i] ?? '0', 10) || 0)
    if (diff !== 0) return Math.sign(diff)
  }
  return 0
}

export function minAppVersion(app: AppName): string | null {
  return env.appMinVersion[app] ?? null
}

/** Whether this app version must update before it can use the API (APP_MIN_VERSION_ADMIN / _PATIENT). */
export function isBelowMinimum(app: AppName, version: string): boolean {
  const min = minAppVersion(app)
  return Boolean(min && compareVersions(version, min) < 0)
}
