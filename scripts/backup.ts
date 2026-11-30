/**
 * Writes one archive with a consistent copy of the database plus the uploads and private folders:
 *   BACKUP_DIR/keshderma-YYYYMMDD-HHMM.tar.gz   (UTC time)
 * and keeps the newest BACKUP_KEEP (default 14). Exits non-zero on any failure, so a scheduled task
 * can report it. On the server, deploy/nightly-backup.sh runs this nightly.
 *   pnpm backup
 */
import Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, DB_FILE } from '../src/lib/db/connection'

const ARCHIVE = /^keshderma-\d{8}-\d{4}\.tar\.gz$/

const backupDir = path.resolve(process.env.BACKUP_DIR ?? path.join(process.cwd(), 'nightly-backups'))
const keep = Math.max(1, Number(process.env.BACKUP_KEEP) || 14)

async function main() {
  // Archives hold every patient record: readable by the owner of the process only.
  process.umask(0o077)
  if (!fs.existsSync(DB_FILE)) throw new Error(`No database at ${DB_FILE}`)
  fs.mkdirSync(backupDir, { recursive: true })

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13)
  const name = `keshderma-${stamp}.tar.gz`
  const work = fs.mkdtempSync(path.join(backupDir, '.tmp-'))
  try {
    // SQLite's backup API gives a consistent copy even while the site is writing.
    const live = new Database(DB_FILE, { readonly: true })
    try {
      await live.backup(path.join(work, 'keshderma.db'))
    } finally {
      live.close()
    }
    const copy = new Database(path.join(work, 'keshderma.db'), { readonly: true })
    const check = copy.pragma('quick_check', { simple: true })
    copy.close()
    if (check !== 'ok') throw new Error(`The database copy failed its integrity check: ${String(check)}`)

    const partial = path.join(work, `${name}.partial`)
    const parts = ['-C', work, 'keshderma.db']
    for (const folder of ['uploads', 'private']) {
      if (fs.existsSync(path.join(DATA_DIR, folder))) parts.push('-C', DATA_DIR, folder)
    }
    execFileSync('tar', ['-czf', partial, ...parts])
    fs.renameSync(partial, path.join(backupDir, name))
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }

  const archives = fs.readdirSync(backupDir).filter((f) => ARCHIVE.test(f)).sort().reverse()
  for (const old of archives.slice(keep)) fs.rmSync(path.join(backupDir, old))

  const size = fs.statSync(path.join(backupDir, name)).size
  console.log(`✓ ${path.join(backupDir, name)} (${(size / 1024 / 1024).toFixed(1)} MB). Keeping ${Math.min(archives.length, keep)}.`)
}

main().catch((error) => {
  console.error('Backup failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})
