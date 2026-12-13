/**
 * Empties the LOCAL development database (drops and recreates it), for `pnpm db:reset`, which then
 * runs `db-setup --dev` to migrate and seed it again. Refuses anything but a database on this machine.
 */
import mysql from 'mysql2/promise'
import { COLLATION, databaseUrl } from '../src/lib/db/connection'

for (const file of ['.env.local', '.env.development']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

async function main() {
  const url = new URL(databaseUrl())
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error(`db:reset only resets a local database; DATABASE_URL points at ${url.hostname}.`)
  }
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unexpected database name "${database}".`)
  url.pathname = '/'
  const conn = await mysql.createConnection({ uri: url.toString() })
  try {
    await conn.query(`drop database if exists \`${database}\``)
    await conn.query(`create database \`${database}\` character set utf8mb4 collate ${COLLATION}`)
    console.log(`✓ Local database ${database} emptied.`)
  } finally {
    await conn.end()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
