import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import * as schema from './schema'

/** Everything the site stores: the database, public uploads and private documents. Shared by every release. */
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), 'data'))
export const DB_FILE = path.join(DATA_DIR, 'keshderma.db')
/** Public images, served at /uploads/<path>. */
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
/** Consent forms, before/after originals and invoice PDFs. Never served directly. */
export const PRIVATE_DIR = path.join(DATA_DIR, 'private')

/** Opens the SQLite database. Shared by the app (./index.ts), the CLI scripts and the tests. */
export function openDatabase(file = DB_FILE) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('foreign_keys = ON')
  return drizzle(sqlite, { schema })
}

export type DB = ReturnType<typeof openDatabase>
