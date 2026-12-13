/**
 * Creates an owner account, or resets an existing account's password and makes it an active owner.
 *   pnpm create-admin owner@clinic.in "a-strong-password" ["Full name"]
 * The owner is asked to set up two-factor at their next sign-in if they haven't already.
 */
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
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

async function main(email: string, password: string) {
  const db = openDatabase()
  try {
    const normalized = email.trim().toLowerCase()
    const passwordHash = bcrypt.hashSync(password, 12)
    // Signs out any session issued before this change.
    const now = new Date().toISOString()

    const created = await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, normalized)).for('update')
      const userId = existing?.id ?? randomUUID()
      if (existing) {
        await tx.update(users).set({ password_hash: passwordHash, password_changed_at: now }).where(eq(users.id, userId))
      } else {
        await tx.insert(users).values({ id: userId, email: normalized, password_hash: passwordHash, password_changed_at: now })
      }
      await tx
        .insert(staff)
        .values({ user_id: userId, full_name: fullName?.trim() || 'Clinic Owner', email: normalized, role: 'owner', active: true })
        .onDuplicateKeyUpdate({ set: { role: 'owner', active: true } })
      return !existing
    })
    console.log(created ? `✓ Owner ${normalized} created.` : `✓ ${normalized} is now an active owner (password reset).`)
  } finally {
    await db.$client.end()
  }
}

main(email, password).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
