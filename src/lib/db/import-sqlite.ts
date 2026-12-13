/**
 * One-off copy of the SQLite database (the site before MySQL) into an empty, migrated MySQL database.
 * Used on cutover day through `IMPORT_SQLITE=1 tsx scripts/db-setup.ts` (the deploy's build step), or
 * by hand with `tsx scripts/sqlite-to-mysql.ts <file>`.
 *
 * - Refuses unless every MySQL table is empty.
 * - Copies every table and column in schema.ts in one transaction, with foreign-key checks off for
 *   the session (rows go in table by table). JSON text is copied byte for byte (and must parse);
 *   timestamps must be ISO strings ("…T…Z") or dates, since queries compare them as text.
 * - Verifies before committing: per table, the row count and a SHA-256 over every row (sorted by
 *   primary key) must match the SQLite side exactly. Any difference rolls everything back.
 *
 * Delete this file, scripts/sqlite-to-mysql.ts and the better-sqlite3 dev dependency once the live
 * site runs on MySQL.
 */
import Database from 'better-sqlite3'
import { is } from 'drizzle-orm'
import { getTableConfig, MySqlTable, type MySqlColumn } from 'drizzle-orm/mysql-core'
import { createHash } from 'node:crypto'
import type { PoolConnection, RowDataPacket } from 'mysql2/promise'
import type { DB } from './connection'
import * as schema from './schema'

const BATCH = 500
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/

type Kind = 'bool' | 'json' | 'timestamp' | 'other'
type TableInfo = { name: string; columns: { name: string; kind: Kind }[]; primaryKey: string[] }

function kindOf(col: MySqlColumn): Kind {
  if (col.columnType === 'MySqlBoolean') return 'bool'
  const type = col.getSQLType()
  if (col.columnType === 'MySqlCustomColumn' && type === 'longtext') return 'json'
  if (type.startsWith('varchar(32) CHARACTER SET ascii') && col.name.endsWith('_at')) return 'timestamp'
  return 'other'
}

export function schemaTables(): TableInfo[] {
  return (Object.values(schema) as unknown[])
    .filter((v): v is MySqlTable => is(v, MySqlTable))
    .map((table) => {
      const config = getTableConfig(table)
      const composite = config.primaryKeys[0]?.columns.map((c) => c.name)
      return {
        name: config.name,
        columns: config.columns.map((c) => ({ name: c.name, kind: kindOf(c) })),
        primaryKey: composite ?? config.columns.filter((c) => c.primary).map((c) => c.name),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

const q = (name: string) => `\`${name.replace(/`/g, '``')}\``

/** A row as comparable values: booleans as 0/1, everything else as stored. */
function normalise(t: TableInfo, row: Record<string, unknown>): unknown[] {
  return t.columns.map(({ name, kind }) => {
    const v = row[name]
    if (v === null || v === undefined) return null
    if (kind === 'bool') return v === true || v === 1 || v === '1' ? 1 : 0
    if (typeof v === 'bigint') return Number(v)
    return v
  })
}

function digest(t: TableInfo, rows: Record<string, unknown>[]): string {
  const keyed = rows.map((r) => ({ key: JSON.stringify(t.primaryKey.map((k) => r[k])), values: normalise(t, r) }))
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const hash = createHash('sha256')
  for (const r of keyed) hash.update(JSON.stringify(r.values)).update('\n')
  return hash.digest('hex')
}

/** Rows that would break the app on MySQL: unparseable JSON or non-ISO timestamps. */
function problems(t: TableInfo, rows: Record<string, unknown>[]): string[] {
  const found: string[] = []
  for (const row of rows) {
    for (const { name, kind } of t.columns) {
      const v = row[name]
      if (v === null || v === undefined) continue
      const where = `${t.name}.${name} (${t.primaryKey.map((k) => String(row[k])).join('/')})`
      if (kind === 'json') {
        try {
          JSON.parse(String(v))
        } catch {
          found.push(`${where}: not valid JSON`)
        }
      } else if (kind === 'timestamp' && !TIMESTAMP.test(String(v))) {
        found.push(`${where}: "${String(v)}" is not an ISO timestamp`)
      }
    }
  }
  return found
}

export type ImportReport = { table: string; rows: number; sha256: string }[]

export async function importFromSqlite(file: string, db: DB, log: (line: string) => void = console.log): Promise<ImportReport> {
  const tables = schemaTables()
  const sqlite = new Database(file, { readonly: true, fileMustExist: true })
  let conn: PoolConnection | undefined
  try {
    const sqliteTables = new Set((sqlite.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name))

    // Read and check everything before touching MySQL.
    const source = new Map<string, Record<string, unknown>[]>()
    const issues: string[] = []
    for (const t of tables) {
      if (!sqliteTables.has(t.name)) throw new Error(`SQLite database has no table ${t.name}. Is it fully migrated?`)
      const sqliteColumns = new Set((sqlite.prepare(`pragma table_info(${q(t.name)})`).all() as { name: string }[]).map((c) => c.name))
      const missing = t.columns.filter((c) => !sqliteColumns.has(c.name)).map((c) => c.name)
      if (missing.length) throw new Error(`SQLite table ${t.name} lacks column(s) ${missing.join(', ')}.`)
      const extra = [...sqliteColumns].filter((c) => !t.columns.some((m) => m.name === c))
      if (extra.length) throw new Error(`SQLite table ${t.name} has column(s) ${extra.join(', ')} that MySQL doesn't; they would be lost.`)
      const rows = sqlite.prepare(`select * from ${q(t.name)}`).all() as Record<string, unknown>[]
      issues.push(...problems(t, rows))
      source.set(t.name, rows)
    }
    if (issues.length) throw new Error(`The SQLite data has ${issues.length} problem(s):\n  ${issues.slice(0, 50).join('\n  ')}`)

    conn = await db.$client.getConnection()
    for (const t of tables) {
      const [rows] = await conn.query<RowDataPacket[]>(`select count(*) as n from ${q(t.name)}`)
      if (Number(rows[0]?.n) > 0) throw new Error(`MySQL table ${t.name} is not empty; the import only runs into an empty database.`)
    }

    await conn.query('SET SESSION foreign_key_checks = 0')
    await conn.beginTransaction()
    const report: ImportReport = []
    try {
      for (const t of tables) {
        const rows = source.get(t.name) ?? []
        const cols = t.columns.map((c) => c.name)
        for (let i = 0; i < rows.length; i += BATCH) {
          const values = rows.slice(i, i + BATCH).map((r) => normalise(t, r))
          await conn.query(`insert into ${q(t.name)} (${cols.map(q).join(', ')}) values ?`, [values])
        }
      }

      // Verify against what MySQL now holds, inside the same transaction.
      const mismatches: string[] = []
      for (const t of tables) {
        const rows = source.get(t.name) ?? []
        const [copied] = await conn.query<RowDataPacket[]>(`select ${t.columns.map((c) => q(c.name)).join(', ')} from ${q(t.name)}`)
        const expected = digest(t, rows)
        const actual = digest(t, copied as Record<string, unknown>[])
        if (copied.length !== rows.length || expected !== actual) {
          mismatches.push(`${t.name}: SQLite ${rows.length} rows / ${expected.slice(0, 12)}, MySQL ${copied.length} rows / ${actual.slice(0, 12)}`)
        }
        report.push({ table: t.name, rows: rows.length, sha256: expected })
      }
      if (mismatches.length) throw new Error(`Copy did not match, nothing was imported:\n  ${mismatches.join('\n  ')}`)

      await conn.commit()
    } catch (e) {
      await conn.rollback()
      throw e
    } finally {
      await conn.query('SET SESSION foreign_key_checks = 1')
    }

    const total = report.reduce((n, r) => n + r.rows, 0)
    log(`✓ Imported ${total} rows in ${report.length} tables from ${file}; counts and checksums match.`)
    for (const r of report) log(`  ${r.table.padEnd(26)} ${String(r.rows).padStart(6)}  ${r.sha256.slice(0, 12)}`)
    return report
  } finally {
    conn?.release()
    sqlite.close()
  }
}
