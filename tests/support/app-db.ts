/**
 * The app's own database (the `db` pool from src/lib/db, on the throwaway database that
 * tests/support/setup.ts created for this file) for tests of code without a `conn` parameter, such
 * as route handlers: every migration applied and the starter content loaded. Call
 * `await setupAppDb()` once at the top level of a test file; setup.ts drops the database afterwards.
 */
import { migrate } from 'drizzle-orm/mysql2/migrator'
import { randomUUID } from 'node:crypto'
import { db, staff, users, type StaffRoleName } from '@/lib/db'
import { hashPassword } from '@/lib/auth/password'
import { iso } from '@/lib/db/time'
import { MIGRATIONS, seedStarter } from './db'

export const TEST_PASSWORD = 'Testing-2026!'

export async function setupAppDb() {
  await migrate(db, { migrationsFolder: MIGRATIONS })
  await seedStarter(db)
  return db
}

// bcrypt is slow on purpose; hash the shared test password once.
let passwordHash: string | undefined

/** A staff login with TEST_PASSWORD. Pass a TOTP secret to give it confirmed two-factor. */
export async function addStaff(email: string, role: StaffRoleName, opts: { totpSecret?: string; doctorId?: string } = {}): Promise<string> {
  passwordHash ??= hashPassword(TEST_PASSWORD)
  const id = randomUUID()
  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id,
      email,
      password_hash: passwordHash,
      ...(opts.totpSecret ? { totp_secret: opts.totpSecret, totp_confirmed_at: iso() } : {}),
    })
    await tx.insert(staff).values({ user_id: id, email, full_name: email.split('@')[0], role, doctor_id: opts.doctorId ?? null })
  })
  return id
}
