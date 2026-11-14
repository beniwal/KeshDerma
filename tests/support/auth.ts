import { expect, type Page } from '@playwright/test'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { totp } from './totp'

export const STAFF_PASSWORD = 'KeshDerma!2026'

/** DATA_DIR from the environment or .env.local, as the dev server sees it. */
function dataDirSetting(): string | undefined {
  if (process.env.DATA_DIR) return process.env.DATA_DIR
  try {
    return /^DATA_DIR=(.*)$/m.exec(fs.readFileSync('.env.local', 'utf8'))?.[1].trim().replace(/^"|"$/g, '') || undefined
  } catch {
    return undefined
  }
}

/** The dev server's data folder (database, uploads/, private/) and its database file. */
export const DATA_DIR = path.resolve(dataDirSetting() ?? path.join(process.cwd(), 'data'))
export const DB_FILE = path.join(DATA_DIR, 'keshderma.db')
export const OWNER_ID = 'aaaaaaaa-0000-4000-8000-000000000001'

type Param = string | number | bigint | boolean | null | undefined | Date | Buffer

/**
 * Runs one SQL statement against the dev database (local test data only). Use `?` placeholders;
 * expand lists with placeholders(). Statements that return rows (SELECT, RETURNING) resolve to
 * the rows; others run and resolve to []. Raw rows hold booleans as 0/1 and JSON columns as text.
 */
export async function sql<T = Record<string, unknown>>(text: string, params: Param[] = []): Promise<T[]> {
  const db = new Database(DB_FILE, { fileMustExist: true })
  try {
    db.pragma('busy_timeout = 5000')
    db.pragma('foreign_keys = ON')
    const values = params.map((v) => (typeof v === 'boolean' ? Number(v) : v instanceof Date ? v.toISOString() : (v ?? null)))
    const stmt = db.prepare(text)
    if (stmt.reader) return stmt.all(...values) as T[]
    stmt.run(...values)
    return []
  } finally {
    db.close()
  }
}

/** `?, ?, ?` for an IN (...) list; pass the values in the same position of the params. */
export function placeholders(values: readonly unknown[]): string {
  return values.map(() => '?').join(', ')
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
 * Sign in as the owner (local test database only). Reuses the confirmed TOTP secret when there is
 * one, reading it from users.totp_secret, so suites don't reset each other's two-factor. Enrols
 * (reading the secret shown on the setup screen) only when none is confirmed yet.
 */
export async function signInOwner(page: Page) {
  const [user] = await sql<{ totp_secret: string | null }>('select totp_secret from users where id = ?', [OWNER_ID])
  if (!user?.totp_secret) await sql('update users set totp_pending_secret = null where id = ?', [OWNER_ID])
  await page.goto('/admin/login')
  await page.fill('input[name=email]', 'owner@keshderma.local')
  await page.fill('input[name=password]', STAFF_PASSWORD)
  await page.click('button[type=submit]')
  await page.waitForURL(/\/admin\/mfa/)
  const secret = user?.totp_secret ?? (await page.locator('code').innerText()).trim()
  // A code can't be used twice: if this 30-second step was already used (another suite signed in
  // moments ago), send the next step's code, which the server accepts for clock drift.
  for (let attempt = 0; attempt < 2; attempt++) {
    const [row] = await sql<{ totp_last_step: number | null }>('select totp_last_step from users where id = ?', [OWNER_ID])
    const used = row?.totp_last_step ?? -1
    await page.fill('input[name=code]', totp(secret, used >= Math.floor(Date.now() / 30_000) ? Date.now() + 30_000 : Date.now()))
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
