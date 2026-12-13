/**
 * Copy a SQLite database (the site before MySQL) into the empty MySQL database at DATABASE_URL,
 * migrating it first. Verifies counts and checksums and rolls back on any difference.
 *
 *   tsx scripts/sqlite-to-mysql.ts [path/to/keshderma.db]     (default: data/keshderma.db)
 *
 * The deploy does the same through `IMPORT_SQLITE=1` (scripts/db-setup.ts). Remove this script once
 * the live site runs on MySQL.
 */
import { migrate } from 'drizzle-orm/mysql2/migrator'
import path from 'node:path'
import { LEGACY_SQLITE_FILE, openDatabase } from '../src/lib/db/connection'
import { importFromSqlite } from '../src/lib/db/import-sqlite'

for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

async function main() {
  const file = path.resolve(process.argv[2] ?? LEGACY_SQLITE_FILE)
  const db = openDatabase()
  try {
    await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') })
    const started = Date.now()
    await importFromSqlite(file, db)
    console.log(`  Took ${((Date.now() - started) / 1000).toFixed(1)} s.`)
  } finally {
    await db.$client.end()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
