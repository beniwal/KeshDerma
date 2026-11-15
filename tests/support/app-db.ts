/**
 * The app's own database (the `db` connection from src/lib/db, at the temporary DATA_DIR that
 * tests/support/setup.ts sets) for tests of code without a `conn` parameter, such as route
 * handlers: every migration applied and the starter content loaded. Call setupAppDb() once at the
 * top level of a test file; setup.ts deletes the folder afterwards.
 */
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import path from 'node:path'
import { db, staff, users, type StaffRoleName } from '@/lib/db'
import { hashPassword } from '@/lib/auth/password'
import { iso } from '@/lib/db/time'
import { seedStarter } from './db'

export const TEST_PASSWORD = 'Testing-2026!'

export function setupAppDb() {
  migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, '../../drizzle') })
  seedStarter(db)
  return db
}

// bcrypt is slow on purpose; hash the shared test password once.
let passwordHash: string | undefined

/** A staff login with TEST_PASSWORD. Pass a TOTP secret to give it confirmed two-factor. */
export function addStaff(email: string, role: StaffRoleName, opts: { totpSecret?: string; doctorId?: string } = {}): string {
  passwordHash ??= hashPassword(TEST_PASSWORD)
  return db.transaction((tx) => {
    const user = tx
      .insert(users)
      .values({
        email,
        password_hash: passwordHash,
        ...(opts.totpSecret ? { totp_secret: opts.totpSecret, totp_confirmed_at: iso() } : {}),
      })
      .returning({ id: users.id })
      .get()
    tx.insert(staff)
      .values({ user_id: user.id, email, full_name: email.split('@')[0], role, doctor_id: opts.doctorId ?? null })
      .run()
    return user.id
  })
}
