/**
 * Vitest setup, run before each test file. The app's `db` (src/lib/db/index.ts) connects to
 * DATABASE_URL as soon as it is first used, so before any test code runs this file:
 *   - points DATA_DIR at a throwaway folder (uploads, private documents), and
 *   - creates an empty throwaway MySQL database for this file and points DATABASE_URL at it
 *     (tests/support/app-db.ts migrates and seeds it when a file needs the app database).
 * Tests never touch the developer's database or uploads.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { afterAll } from 'vitest'
import { createDatabase, dropDatabase, urlFor } from './mysql'

if (!process.env.TEST_SERVER_DATABASE_URL) {
  if (!process.env.DATABASE_URL) {
    // Only the server address: the rest of .env.local (mail, payment and captcha keys, MFA switches)
    // must not leak into tests.
    try {
      const local = parseEnv(fs.readFileSync(path.resolve(import.meta.dirname, '../../.env.local'), 'utf8'))
      if (local.DATABASE_URL) process.env.DATABASE_URL = local.DATABASE_URL
    } catch {}
  }
  if (process.env.DATABASE_URL) process.env.TEST_SERVER_DATABASE_URL = process.env.DATABASE_URL
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keshderma-test-data-'))
process.env.DATA_DIR = dir

const appDatabase = await createDatabase()
process.env.DATABASE_URL = urlFor(appDatabase)

afterAll(async () => {
  // Close the app connection pool if this file used it, then drop its database and the folder.
  const g = globalThis as { keshdermaDb?: { $client: { end(): Promise<void> } } }
  await g.keshdermaDb?.$client.end()
  delete g.keshdermaDb
  await dropDatabase(appDatabase)
  fs.rmSync(dir, { recursive: true, force: true })
})
