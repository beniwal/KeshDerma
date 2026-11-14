/**
 * Creates an owner account, or resets an existing account's password and makes it an active owner.
 *   pnpm create-admin owner@clinic.in "a-strong-password" ["Full name"]
 * The owner is asked to set up two-factor at their next sign-in if they haven't already.
 */
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { openDatabase } from '../src/lib/db/connection'
import { staff, users } from '../src/lib/db/schema'

for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

const [email, password, fullName] = process.argv.slice(2)
if (!email || !password || password.length < 10) {
  console.error('Usage: pnpm create-admin <email> <password (10+ characters)> ["Full name"]')
  process.exit(1)
}

const db = openDatabase()
const normalized = email.trim().toLowerCase()
const passwordHash = bcrypt.hashSync(password, 12)
// Signs out any session issued before this change.
const now = new Date().toISOString()

const created = db.transaction((tx) => {
  const existing = tx.select({ id: users.id }).from(users).where(eq(users.email, normalized)).get()
  const userId =
    existing?.id ??
    tx.insert(users).values({ email: normalized, password_hash: passwordHash, password_changed_at: now }).returning({ id: users.id }).get().id
  if (existing) tx.update(users).set({ password_hash: passwordHash, password_changed_at: now }).where(eq(users.id, userId)).run()
  tx.insert(staff)
    .values({ user_id: userId, full_name: fullName?.trim() || 'Clinic Owner', email: normalized, role: 'owner', active: true })
    .onConflictDoUpdate({ target: staff.user_id, set: { role: 'owner', active: true } })
    .run()
  return !existing
})
console.log(created ? `✓ Owner ${normalized} created.` : `✓ ${normalized} is now an active owner (password reset).`)
