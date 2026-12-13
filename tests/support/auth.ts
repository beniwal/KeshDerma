import { expect, type Page } from '@playwright/test'
import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from 'mysql2/promise'
import fs from 'node:fs'
import path from 'node:path'
import { poolOptions, SESSION_SQL } from '../../src/lib/db/connection'
import { totp } from './totp'

export const STAFF_PASSWORD = 'KeshDerma!2026'

// The dev server Playwright starts reads .env.local; read it too when the variables aren't set already.
if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile('.env.local')
  } catch {}
}

/** DATA_DIR from the environment or .env.local, as the dev server sees it. */
function dataDirSetting(): string | undefined {
  if (process.env.DATA_DIR) return process.env.DATA_DIR
  try {
    return /^DATA_DIR=(.*)$/m.exec(fs.readFileSync('.env.local', 'utf8'))?.[1].trim().replace(/^"|"$/g, '') || undefined
  } catch {
    return undefined
  }
}

/** The dev server's data folder (uploads/, private/). The database itself is MySQL, at DATABASE_URL. */
export const DATA_DIR = path.resolve(dataDirSetting() ?? path.join(process.cwd(), 'data'))
export const OWNER_ID = 'aaaaaaaa-0000-4000-8000-000000000001'

type Param = string | number | boolean | null | undefined | Buffer

// One pool per Playwright worker, opened on first use. It is not closed explicitly: Playwright ends
// each worker process once its tests and hooks are done, which closes the connections.
let pool: Pool | undefined
function getPool(): Pool {
  if (!pool) {
    pool = mysql.createPool({ ...poolOptions(), connectionLimit: 2 })
    // Same session settings as the app (strict mode, UTC, READ COMMITTED), set before any query.
    pool.on('connection', (conn) => {
      for (const statement of SESSION_SQL) {
        ;(conn as unknown as { query(sql: string, cb: (e: unknown) => void): void }).query(statement, (e) => {
          if (e) console.error('[e2e db] session setup failed', e)
        })
      }
    })
  }
  return pool
}

type Query = <T = Record<string, unknown>>(text: string, params?: Param[]) => Promise<T[]>

function runOn(conn: Pool | PoolConnection): Query {
  return async <T>(text: string, params: Param[] = []) => {
    const values = params.map((v) => (typeof v === 'boolean' ? Number(v) : (v ?? null)))
    const [result] = await conn.query(text, values)
    if (Array.isArray(result)) return result as T[]
    return [{ affectedRows: (result as ResultSetHeader).affectedRows } as T]
  }
}

/**
 * Runs one SQL statement against the dev database (local test data only). Use `?` placeholders;
 * expand lists with placeholders(). SELECTs resolve to the rows; other statements resolve to
 * `[{ affectedRows }]`. Raw rows hold booleans as 0/1 and JSON columns as text. Pass timestamps as
 * ISO strings (`new Date().toISOString()`), the format the app stores, never Date objects.
 */
export const sql: Query = (text, params) => runOn(getPool())(text, params)

/**
 * Runs `fn` in one transaction on one connection (commit when it resolves, rollback when it
 * throws). `q` works like sql(); use it for every statement inside, e.g. `select … for update`.
 */
export async function transaction<T>(fn: (q: Query) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection()
  try {
    await conn.beginTransaction()
    try {
      const result = await fn(runOn(conn))
      await conn.commit()
      return result
    } catch (e) {
      await conn.rollback()
      throw e
    }
  } finally {
    conn.release()
  }
}

/**
 * `?, ?, ?` for an IN (...) list; pass the values in the same position of the params. An empty list
 * gives `null`, so `in (null)` matches nothing (MySQL rejects an empty `in ()`).
 */
export function placeholders(values: readonly unknown[]): string {
  return values.length ? values.map(() => '?').join(', ') : 'null'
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
