/**
 * Applies pending migrations and seeds starter content into an empty database. `pnpm dev` and
 * `pnpm build` run it first.
 *
 *   tsx scripts/db-setup.ts          migrations, starter content, first owner from ADMIN_EMAIL
 *   tsx scripts/db-setup.ts --dev    also the local staff logins (development only)
 *
 * If ADMIN_EMAIL is set and there is no owner yet, it creates one, so the first owner on a server
 * can be set up through the deploy environment, without shell access. They are asked to set up
 * two-factor at their first sign-in.
 */
import bcrypt from 'bcryptjs'
import { and, eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { openDatabase, DB_FILE } from '../src/lib/db/connection'
import * as s from '../src/lib/db/schema'
import { applyContentReleases } from '../src/lib/db/seed/releases'

// Runs before Next loads env files, so read them here (values already in the environment win).
for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

const dev = process.argv.includes('--dev')
const db = openDatabase()
migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') })

type Starter = {
  settings: (typeof s.settings.$inferInsert)[]
  doctors: (typeof s.doctors.$inferInsert)[]
  services: (typeof s.services.$inferInsert)[]
  availability_rules: (typeof s.availability_rules.$inferInsert)[]
  content_pages: (typeof s.content_pages.$inferInsert)[]
  blog_categories: (typeof s.blog_categories.$inferInsert)[]
  blog_posts: (typeof s.blog_posts.$inferInsert)[]
  blog_post_categories: (typeof s.blog_post_categories.$inferInsert)[]
  testimonials: (typeof s.testimonials.$inferInsert)[]
}

const seeded = db.select({ key: s.settings.key }).from(s.settings).limit(1).all().length > 0
if (!seeded) {
  // Placeholder clinic facts, the doctor, services, hours, condition and treatment pages, doctor-
  // reviewed blog articles, and SAMPLE testimonials (marked is_sample, shown with "Sample content").
  // Everything placeholder is listed on the admin dashboard under "Needs attention".
  const starter = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/lib/db/seed/starter.json'), 'utf8')) as Starter
  db.transaction((tx) => {
    tx.insert(s.settings).values(starter.settings).run()
    tx.insert(s.doctors).values(starter.doctors).run()
    tx.insert(s.services).values(starter.services).run()
    tx.insert(s.availability_rules).values(starter.availability_rules).run()
    tx.insert(s.content_pages).values(starter.content_pages).run()
    tx.insert(s.blog_categories).values(starter.blog_categories).run()
    tx.insert(s.blog_posts).values(starter.blog_posts).run()
    tx.insert(s.blog_post_categories).values(starter.blog_post_categories).run()
    tx.insert(s.testimonials).values(starter.testimonials).run()
  })
  console.log(`✓ Database created at ${DB_FILE} with starter content.`)
} else {
  console.log('✓ Database up to date.')
}

// One-off content changes for databases created before them (see src/lib/db/seed/releases.ts).
for (const id of applyContentReleases(db)) console.log(`✓ Content release ${id} applied.`)

function upsertStaff(p: { id?: string; email: string; fullName: string; role: s.StaffRoleName; doctorId?: string | null; password: string }) {
  const passwordHash = bcrypt.hashSync(p.password, 12)
  const now = new Date().toISOString()
  db.transaction((tx) => {
    const existing = tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, p.email)).get()
    const userId =
      existing?.id ??
      tx
        .insert(s.users)
        .values({ ...(p.id ? { id: p.id } : {}), email: p.email, password_hash: passwordHash, password_changed_at: now })
        .returning({ id: s.users.id })
        .get().id
    // Always set the password, even for an existing account, so nobody else's password survives.
    if (existing) tx.update(s.users).set({ password_hash: passwordHash, password_changed_at: now }).where(eq(s.users.id, userId)).run()
    tx.insert(s.staff)
      .values({ user_id: userId, full_name: p.fullName, email: p.email, role: p.role, doctor_id: p.doctorId ?? null, active: true })
      .onConflictDoUpdate({ target: s.staff.user_id, set: { role: p.role, active: true } })
      .run()
  })
}

// Local staff logins, for development and the end-to-end tests only. Password for all: KeshDerma!2026
// The owner is asked to set up two-factor on first sign-in.
if (dev && !db.select({ id: s.users.id }).from(s.users).limit(1).get()) {
  const doctorId = db.select({ id: s.doctors.id }).from(s.doctors).orderBy(s.doctors.sort).limit(1).get()?.id ?? null
  const logins = [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'owner@keshderma.local', fullName: 'Clinic Owner', role: 'owner' as const },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', email: 'doctor@keshderma.local', fullName: 'Dr. Devendra', role: 'doctor' as const, doctorId },
    { id: 'aaaaaaaa-0000-4000-8000-000000000003', email: 'reception@keshderma.local', fullName: 'Front Desk', role: 'reception' as const },
    { id: 'aaaaaaaa-0000-4000-8000-000000000004', email: 'editor@keshderma.local', fullName: 'Content Editor', role: 'editor' as const },
  ]
  for (const login of logins) upsertStaff({ ...login, password: 'KeshDerma!2026' })
  console.log('✓ Local staff logins created (password KeshDerma!2026).')
}

const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
const hasOwner = Boolean(
  db
    .select({ id: s.staff.user_id })
    .from(s.staff)
    .where(and(eq(s.staff.role, 'owner'), eq(s.staff.active, true)))
    .get(),
)
if (adminEmail && !hasOwner) {
  const given = process.env.ADMIN_PASSWORD ?? ''
  upsertStaff({
    email: adminEmail,
    fullName: process.env.ADMIN_NAME?.trim() || 'Clinic Owner',
    role: 'owner',
    password: given.length >= 10 ? given : crypto.randomBytes(24).toString('base64url'),
  })
  console.log(`✓ Owner ${adminEmail} created from ADMIN_EMAIL.`)
  if (given.length < 10) console.log('  No ADMIN_PASSWORD (10+ characters) was set: use “Forgot password” on /admin/login to choose one.')
} else if (!hasOwner) {
  console.log('  No owner yet. Set ADMIN_EMAIL (and ADMIN_PASSWORD), or run: pnpm create-admin <email> <password>')
}
