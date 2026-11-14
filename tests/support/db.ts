/**
 * Throwaway SQLite databases for the database tests. Each one is a temporary file with every
 * migration in drizzle/ applied and the starter content loaded (what `pnpm db:setup` seeds), so the
 * tests need no running services and never touch data/keshderma.db.
 */
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'
import { openDatabase, type DB } from '@/lib/db/connection'
import * as s from '@/lib/db/schema'

const ROOT = path.resolve(import.meta.dirname, '../..')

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

/** The starter content (src/lib/db/seed/starter.json): settings, the doctor, services, hours, pages, blog, sample testimonials. */
export function loadStarter(): Starter {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'src/lib/db/seed/starter.json'), 'utf8')) as Starter
}

/** Seeds the starter content into an empty, migrated database (same order as scripts/db-setup.ts). */
export function seedStarter(db: DB, starter = loadStarter()) {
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
}

/** The error `fn` throws; fails the test when it does not throw. */
export function errorOf(fn: () => unknown): unknown {
  try {
    fn()
  } catch (e) {
    return e
  }
  throw new Error('Expected the operation to throw, but it succeeded')
}

/**
 * A fresh, migrated and seeded database in os.tmpdir(). Call it at the top level of a test file:
 * the database is closed and deleted after that file's tests. Open a second connection to the same
 * file with `openDatabase(db.$client.name)`.
 */
export function createTestDb(): DB {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keshderma-db-test-'))
  const db = openDatabase(path.join(dir, 'keshderma.db'))
  migrate(db, { migrationsFolder: path.join(ROOT, 'drizzle') })
  seedStarter(db)
  afterAll(() => {
    db.$client.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return db
}
