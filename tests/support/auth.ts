import { expect, type Page } from '@playwright/test'
import pg from 'pg'
import { totp } from './totp'

export const STAFF_PASSWORD = 'KeshDerma!2026'
export const DB_URL = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
export const OWNER_ID = 'aaaaaaaa-0000-4000-8000-000000000001'

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client(DB_URL)
  await client.connect()
  try {
    const res = await client.query(text, params)
    return res.rows as T[]
  } finally {
    await client.end()
  }
}

/** Sign in as a non-owner staff member (no two-factor). */
export async function signIn(page: Page, email: string) {
  await page.goto('/admin/login')
  await page.fill('input[name=email]', email)
  await page.fill('input[name=password]', STAFF_PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL((u) => !u.pathname.startsWith('/admin/login'))
}

/**
 * Sign in as the owner (local test database only). Reuses the verified TOTP factor when one exists,
 * reading its secret from auth.mfa_factors, so suites running in parallel don't reset each other's
 * factor. Enrols a factor only when none is verified yet.
 */
export async function signInOwner(page: Page) {
  const [factor] = await sql<{ secret: string }>(
    "select secret from auth.mfa_factors where user_id = $1 and factor_type = 'totp' and status = 'verified' order by created_at desc limit 1",
    [OWNER_ID],
  )
  if (!factor) await sql("delete from auth.mfa_factors where user_id = $1 and status = 'unverified'", [OWNER_ID])
  await page.goto('/admin/login')
  await page.fill('input[name=email]', 'owner@keshderma.local')
  await page.fill('input[name=password]', STAFF_PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL(/\/admin\/mfa/)
  const secret = factor?.secret ?? (await page.locator('code').innerText()).trim()
  // A code can be rejected if another suite used it in the same 30-second window; retry in the next one.
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.fill('input[name=code]', totp(secret))
    await page.click('button[type=submit]')
    const done = await page
      .waitForURL((u) => u.pathname === '/admin', { timeout: 10_000 })
      .then(() => true)
      .catch(() => false)
    if (done) break
    if (attempt === 1) throw new Error('Owner two-factor verification failed twice')
    await page.waitForTimeout(31_000 - (Date.now() % 30_000))
  }
  await expect(page.locator('h1').first()).toContainText(/Good (morning|afternoon|evening)/)
}
