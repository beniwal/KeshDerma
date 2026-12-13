/**
 * Throwaway MySQL databases for the database tests. Each one has every migration in drizzle/ applied
 * and the starter content loaded (what `pnpm db:setup` seeds), and is dropped after its test file.
 */
import { migrate } from 'drizzle-orm/mysql2/migrator'
import fs from 'node:fs'
import path from 'node:path'
import { afterAll } from 'vitest'
import { openDatabase, type DB } from '@/lib/db/connection'
import * as s from '@/lib/db/schema'
import { createDatabase, dropDatabase, urlFor } from './mysql'

const ROOT = path.resolve(import.meta.dirname, '../..')
export const MIGRATIONS = path.join(ROOT, 'drizzle')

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
export async function seedStarter(db: DB, starter = loadStarter()) {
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

/** The error `fn` throws or rejects with; fails the test when it succeeds. */
export async function errorOf(fn: () => unknown): Promise<unknown> {
  try {
    await fn()
  } catch (e) {
    return e
  }
  throw new Error('Expected the operation to throw, but it succeeded')
}

const urls = new WeakMap<DB, string>()

/** The connection URL of a database from createTestDb(), e.g. to open a second pool to it. */
export function urlOf(db: DB): string {
  const url = urls.get(db)
  if (!url) throw new Error('Not a database from createTestDb()')
  return url
}

/**
 * A fresh, migrated and seeded database. Call it at the top level of a test file
 * (`const db = await createTestDb()`): it is dropped after that file's tests. Open a second
 * connection pool to the same database with `openDatabase(urlOf(db))`.
 */
export async function createTestDb(): Promise<DB> {
  const name = await createDatabase()
  const url = urlFor(name)
  const db = openDatabase(url)
  urls.set(db, url)
  afterAll(async () => {
    await db.$client.end()
    await dropDatabase(name)
  })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  await seedStarter(db)
  return db
}
