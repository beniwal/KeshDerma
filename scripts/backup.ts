/**
 * Backups of the MySQL database (and the uploaded files).
 *
 *   pnpm backup
 *     One archive with a consistent dump of the database plus the uploads and private folders:
 *     BACKUP_DIR/keshderma-YYYYMMDD-HHMM.tar.gz (UTC time), keeping the newest BACKUP_KEEP (default 14).
 *     On the server, deploy/nightly-backup.sh runs this nightly.
 *
 *   tsx scripts/backup.ts --db-only <file.sql.gz>
 *     Just the database, gzipped. The deploy takes one before every release's migrations.
 *
 * The dump is `mysqldump --single-transaction`: a consistent snapshot while the site keeps writing.
 * Restore with: gunzip -c keshderma.sql.gz | mysql <database>   (or: mysql <database> < keshderma.sql)
 * Exits non-zero on any failure, so a scheduled task can report it.
 */
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createGzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { DATA_DIR, databaseUrl } from '../src/lib/db/connection'

for (const file of ['.env.production', '.env.local']) {
  try {
    process.loadEnvFile(file)
  } catch {}
}

const ARCHIVE = /^keshderma-\d{8}-\d{4}\.tar\.gz$/
const DONE = /-- Dump completed/

/** mysqldump options file: keeps the password out of the process list. Readable by us only. */
function writeOptionsFile(dir: string): { file: string; database: string } {
  const url = new URL(databaseUrl())
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (!database) throw new Error('DATABASE_URL has no database name.')
  const lines = [
    '[client]',
    `user=${decodeURIComponent(url.username)}`,
    `password="${decodeURIComponent(url.password).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`,
    `host=${url.hostname || 'localhost'}`,
    `port=${url.port || '3306'}`,
  ]
  const file = path.join(dir, 'client.cnf')
  fs.writeFileSync(file, lines.join('\n') + '\n', { mode: 0o600 })
  return { file, database }
}

/** Dump the database to `out` (gzipped when it ends in .gz). Fails unless the dump completed. */
async function dumpDatabase(out: string) {
  const work = fs.mkdtempSync(path.join(path.dirname(out), '.dump-'))
  try {
    const { file, database } = writeOptionsFile(work)
    const args = [
      `--defaults-extra-file=${file}`,
      '--single-transaction',
      '--quick',
      '--no-tablespaces',
      '--set-gtid-purged=OFF',
      '--default-character-set=utf8mb4',
      '--hex-blob',
      '--triggers',
      '--routines',
      '--events',
      database,
    ]
    const child = spawn('mysqldump', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    const exited = new Promise<number>((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (code) => resolve(code ?? 1))
    })
    const partial = `${out}.partial`
    // The last chunk of the dump, to check its "Dump completed" trailer.
    let tail = ''
    child.stdout.on('data', (d: Buffer) => (tail = (tail + d.toString()).slice(-200)))
    const sink = fs.createWriteStream(partial, { mode: 0o600 })
    await (out.endsWith('.gz') ? pipeline(child.stdout, createGzip(), sink) : pipeline(child.stdout, sink))
    const code = await exited
    if (code !== 0) throw new Error(`mysqldump failed (exit ${code}): ${stderr.trim()}`)
    if (!DONE.test(tail)) throw new Error('mysqldump output is incomplete (no "Dump completed" trailer).')
    fs.renameSync(partial, out)
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

async function archive() {
  const backupDir = path.resolve(process.env.BACKUP_DIR ?? path.join(process.cwd(), 'nightly-backups'))
  const keep = Math.max(1, Number(process.env.BACKUP_KEEP) || 14)
  fs.mkdirSync(backupDir, { recursive: true })

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13)
  const name = `keshderma-${stamp}.tar.gz`
  const work = fs.mkdtempSync(path.join(backupDir, '.tmp-'))
  try {
    await dumpDatabase(path.join(work, 'keshderma.sql'))
    const partial = path.join(work, `${name}.partial`)
    const parts = ['-C', work, 'keshderma.sql']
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

async function main() {
  // Backups hold every patient record: readable by the owner of the process only.
  process.umask(0o077)
  const i = process.argv.indexOf('--db-only')
  if (i >= 0) {
    const out = process.argv[i + 1]
    if (!out) throw new Error('Usage: tsx scripts/backup.ts --db-only <file.sql.gz>')
    const target = path.resolve(out)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    await dumpDatabase(target)
    console.log(`✓ Database dumped to ${target} (${(fs.statSync(target).size / 1024).toFixed(0)} KB).`)
    return
  }
  await archive()
}

main().catch((error) => {
  console.error('Backup failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})
