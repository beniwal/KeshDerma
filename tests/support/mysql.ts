/**
 * Throwaway MariaDB databases for tests. The server comes from DATABASE_URL (in CI the workflow sets it;
 * locally .env.local). Each test database is named keshderma_t_<random> and dropped after its file,
 * so tests never touch the development database. The user needs CREATE/DROP on keshderma_t_%.
 */
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'

/** The server URL the tests started with (setup.ts captures it before pointing DATABASE_URL elsewhere). */
export function serverUrl(): string {
  const url = process.env.TEST_SERVER_DATABASE_URL ?? process.env.DATABASE_URL
  if (!url) {
    throw new Error('Tests need a MySQL server: set DATABASE_URL (e.g. in .env.local) to a user that may create keshderma_t_* databases.')
  }
  return url
}

/** The URL of `database` on the test server. */
export function urlFor(database: string): string {
  const url = new URL(serverUrl())
  url.pathname = `/${database}`
  return url.toString()
}

async function admin<T>(fn: (conn: mysql.Connection) => Promise<T>): Promise<T> {
  const url = new URL(serverUrl())
  url.pathname = '/'
  const conn = await mysql.createConnection({ uri: url.toString() })
  try {
    return await fn(conn)
  } finally {
    await conn.end()
  }
}

/** Creates an empty, uniquely named database and returns its name. */
export async function createDatabase(): Promise<string> {
  const name = `keshderma_t_${randomBytes(6).toString('hex')}`
  // COLLATION in src/lib/db/connection.ts. Not imported: that module reads DATA_DIR when loaded,
  // and setup.ts sets DATA_DIR after importing this file.
  await admin((c) => c.query(`create database \`${name}\` character set utf8mb4 collate utf8mb4_unicode_520_ci`))
  return name
}

export async function dropDatabase(name: string): Promise<void> {
  if (!/^keshderma_t_[0-9a-f]+$/.test(name)) throw new Error(`Refusing to drop ${name}: not a test database.`)
  await admin((c) => c.query(`drop database if exists \`${name}\``))
}
