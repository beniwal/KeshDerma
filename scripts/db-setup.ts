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
 *
 * Moving from SQLite: with IMPORT_SQLITE=1 and an empty MySQL database, the old SQLite database
 * (data/keshderma.db) is copied in and verified instead of seeding starter content
 * (src/lib/db/import-sqlite.ts). Without it, a build refuses to seed over an empty database while
 * that file exists, so the live data can't be silently left behind.
 */
import bcrypt from 'bcryptjs'
import { and, eq } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/mysql2/migrator'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { LEGACY_SQLITE_FILE, openDatabase, type DB } from '../src/lib/db/connection'
import * as s from '../src/lib/db/schema'
import { applyContentReleases } from '../src/lib/db/seed/releases'

// Runs before Next loads env files, so read them here (values already in the environment win).
for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

const dev = process.argv.includes('--dev')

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

/** New tables take the database's default character set: make sure it is utf8mb4. */
async function ensureUtf8mb4(db: DB) {
  const [rows] = await db.$client.query(
    'select default_character_set_name as cs, default_collation_name as coll from information_schema.schemata where schema_name = database()',
  )
  const row = (rows as { cs: string; coll: string }[])[0]
  if (row && (row.cs !== 'utf8mb4' || row.coll !== 'utf8mb4_0900_ai_ci')) {
    await db.$client.query('alter database character set utf8mb4 collate utf8mb4_0900_ai_ci')
    console.log(`✓ Database character set changed from ${row.cs}/${row.coll} to utf8mb4/utf8mb4_0900_ai_ci.`)
  }
}

async function seedStarter(db: DB) {
  // Placeholder clinic facts, the doctor, services, hours, condition and treatment pages, doctor-
  // reviewed blog articles, and SAMPLE testimonials (marked is_sample, shown with "Sample content").
  // Everything placeholder is listed on the admin dashboard under "Needs attention".
  const starter = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src/lib/db/seed/starter.json'), 'utf8')) as Starter
  await db.transaction(async (tx) => {
    await tx.insert(s.settings).values(starter.settings)
    await tx.insert(s.doctors).values(starter.doctors)
    await tx.insert(s.services).values(starter.services)
    await tx.insert(s.availability_rules).values(starter.availability_rules)
    await tx.insert(s.content_pages).values(starter.content_pages)
    await tx.insert(s.blog_categories).values(starter.blog_categories)
    await tx.insert(s.blog_posts).values(starter.blog_posts)
    await tx.insert(s.blog_post_categories).values(starter.blog_post_categories)
    await tx.insert(s.testimonials).values(starter.testimonials)
  })
}

async function upsertStaff(
  db: DB,
  p: { id?: string; email: string; fullName: string; role: s.StaffRoleName; doctorId?: string | null; password: string },
) {
  const passwordHash = bcrypt.hashSync(p.password, 12)
  const now = new Date().toISOString()
  await db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, p.email)).for('update')
    const userId = existing?.id ?? p.id ?? crypto.randomUUID()
    if (existing) {
      // Always set the password, even for an existing account, so nobody else's password survives.
      await tx.update(s.users).set({ password_hash: passwordHash, password_changed_at: now }).where(eq(s.users.id, userId))
    } else {
      await tx.insert(s.users).values({ id: userId, email: p.email, password_hash: passwordHash, password_changed_at: now })
    }
    await tx
      .insert(s.staff)
      .values({ user_id: userId, full_name: p.fullName, email: p.email, role: p.role, doctor_id: p.doctorId ?? null, active: true })
      .onDuplicateKeyUpdate({ set: { role: p.role, active: true } })
  })
}

async function main() {
  const db = openDatabase()
  try {
    await ensureUtf8mb4(db)
    await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') })

    const [any] = await db.select({ key: s.settings.key }).from(s.settings).limit(1)
    if (!any) {
      const legacy = fs.existsSync(LEGACY_SQLITE_FILE)
      if (process.env.IMPORT_SQLITE === '1') {
        if (!legacy) throw new Error(`IMPORT_SQLITE=1 but there is no SQLite database at ${LEGACY_SQLITE_FILE}.`)
        // Loaded only when importing: it needs better-sqlite3, which goes once the move is done.
        const { importFromSqlite } = await import('../src/lib/db/import-sqlite')
        await importFromSqlite(LEGACY_SQLITE_FILE, db)
      } else if (legacy && !dev) {
        throw new Error(
          `The MySQL database is empty but ${LEGACY_SQLITE_FILE} exists. Set IMPORT_SQLITE=1 to copy it in, ` +
            'or move the file away to start with starter content.',
        )
      } else {
        if (legacy) console.log(`  Note: ${LEGACY_SQLITE_FILE} is not imported (run with IMPORT_SQLITE=1 to copy it in).`)
        await seedStarter(db)
        console.log('✓ Database created with starter content.')
      }
    } else {
      console.log('✓ Database up to date.')
    }

    // One-off content changes for databases created before them (see src/lib/db/seed/releases.ts).
    for (const id of await applyContentReleases(db)) console.log(`✓ Content release ${id} applied.`)

    // Local staff logins, for development and the end-to-end tests only. Password for all: KeshDerma!2026
    // The owner is asked to set up two-factor on first sign-in.
    const [anyUser] = await db.select({ id: s.users.id }).from(s.users).limit(1)
    if (dev && !anyUser) {
      const [doctor] = await db.select({ id: s.doctors.id }).from(s.doctors).orderBy(s.doctors.sort).limit(1)
      const doctorId = doctor?.id ?? null
      const logins = [
        { id: 'aaaaaaaa-0000-4000-8000-000000000001', email: 'owner@keshderma.local', fullName: 'Clinic Owner', role: 'owner' as const },
        { id: 'aaaaaaaa-0000-4000-8000-000000000002', email: 'doctor@keshderma.local', fullName: 'Dr. Devendra', role: 'doctor' as const, doctorId },
        { id: 'aaaaaaaa-0000-4000-8000-000000000003', email: 'reception@keshderma.local', fullName: 'Front Desk', role: 'reception' as const },
        { id: 'aaaaaaaa-0000-4000-8000-000000000004', email: 'editor@keshderma.local', fullName: 'Content Editor', role: 'editor' as const },
      ]
      for (const login of logins) await upsertStaff(db, { ...login, password: 'KeshDerma!2026' })
      console.log('✓ Local staff logins created (password KeshDerma!2026).')
    }

    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase()
    const [owner] = await db
      .select({ id: s.staff.user_id })
      .from(s.staff)
      .where(and(eq(s.staff.role, 'owner'), eq(s.staff.active, true)))
      .limit(1)
    if (adminEmail && !owner) {
      const given = process.env.ADMIN_PASSWORD ?? ''
      await upsertStaff(db, {
        email: adminEmail,
        fullName: process.env.ADMIN_NAME?.trim() || 'Clinic Owner',
        role: 'owner',
        password: given.length >= 10 ? given : crypto.randomBytes(24).toString('base64url'),
      })
      console.log(`✓ Owner ${adminEmail} created from ADMIN_EMAIL.`)
      if (given.length < 10) console.log('  No ADMIN_PASSWORD (10+ characters) was set: use “Forgot password” on /admin/login to choose one.')
    } else if (!owner) {
      console.log('  No owner yet. Set ADMIN_EMAIL (and ADMIN_PASSWORD), or run: pnpm create-admin <email> <password>')
    }
  } finally {
    await db.$client.end()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
