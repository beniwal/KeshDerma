import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2'
import type { PoolConnection as CoreConnection } from 'mysql2'
import mysql, { type Pool, type PoolOptions } from 'mysql2/promise'
import path from 'node:path'
import * as schema from './schema'

/** Public uploads and private documents. Shared by every release. The database itself is MySQL. */
export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), 'data'))
/** Public images, served at /uploads/<path>. */
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
/** Consent forms, before/after originals and invoice PDFs. Never served directly. */
export const PRIVATE_DIR = path.join(DATA_DIR, 'private')
/** The SQLite database the site used before MySQL; read once by the importer (./import-sqlite.ts). */
export const LEGACY_SQLITE_FILE = path.join(DATA_DIR, 'keshderma.db')

/**
 * Every connection runs in strict mode, UTC and READ COMMITTED, whatever the server's own settings:
 * - a server with an empty sql_mode would otherwise silently truncate or coerce bad values;
 * - READ COMMITTED: each statement sees everything committed before it. The procedures lock a row
 *   (SELECT … FOR UPDATE) and then check other rows with plain reads; under MySQL's default
 *   REPEATABLE READ those reads could come from a snapshot taken before the lock was granted, and
 *   miss the very write the lock waited for (e.g. a booking committed by the other request).
 */
export const SESSION_SQL =
  "SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION,ONLY_FULL_GROUP_BY', time_zone = '+00:00', transaction_isolation = 'READ-COMMITTED'"

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set (mysql://user:password@host:3306/database).')
  return url
}

/** Connection options shared by the app pool, the scripts and the tests. */
export function poolOptions(url = databaseUrl()): PoolOptions {
  return {
    uri: url,
    connectionLimit: 10,
    charset: 'UTF8MB4_0900_AI_CI',
    timezone: 'Z',
    dateStrings: true,
    decimalNumbers: true,
    supportBigNumbers: true,
  }
}

function createPool(url: string): Pool {
  const pool = mysql.createPool(poolOptions(url))
  // Runs before any query on a new connection: commands on one connection run in order. The promise
  // pool re-emits the core (callback-style) connection here, hence the callback.
  pool.on('connection', (conn) => {
    ;(conn as unknown as CoreConnection).query(SESSION_SQL, (e: unknown) => {
      if (e) console.error('[db] session setup failed', e)
    })
  })
  return pool
}

/** Opens a MySQL connection pool. Shared by the app (./index.ts), the CLI scripts and the tests. */
export function openDatabase(url = databaseUrl()) {
  return drizzle({ client: createPool(url), schema, mode: 'default' })
}

export type DB = MySql2Database<typeof schema> & { $client: Pool }
/** A transaction handle, as passed to `db.transaction((tx) => …)`. */
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0]
/** Anything queries can run on: the pool or an open transaction. */
export type Conn = DB | Tx
