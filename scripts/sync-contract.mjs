/**
 * Copies the /api/v1 contract (src/lib/api/v1/contract: zod schemas and types, no server imports)
 * into the mobile workspace, where the apps import it as @keshderma/contract. Copying, rather than
 * pointing Metro at src/, keeps mobile/ self-contained for EAS cloud builds.
 *
 *   pnpm contract:sync    write the copy
 *   pnpm contract:check   fail when the copy is out of date (CI)
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const from = path.join(root, 'src/lib/api/v1/contract')
const to = path.join(root, 'mobile/packages/contract/src')
const check = process.argv.includes('--check')
const header = '// Copied from src/lib/api/v1/contract by scripts/sync-contract.mjs. Edit the original, then run pnpm contract:sync.\n'

const sources = fs.readdirSync(from).filter((f) => f.endsWith('.ts')).sort()
const expected = new Map(sources.map((f) => [f, header + fs.readFileSync(path.join(from, f), 'utf8')]))
expected.set('index.ts', header + sources.map((f) => `export * from './${f.replace(/\.ts$/, '')}'\n`).join(''))

const present = fs.existsSync(to) ? fs.readdirSync(to).filter((f) => f.endsWith('.ts')) : []
const stale = present.filter((f) => !expected.has(f))
const changed = [...expected].filter(([f, body]) => !present.includes(f) || fs.readFileSync(path.join(to, f), 'utf8') !== body).map(([f]) => f)

if (check) {
  if (changed.length || stale.length) {
    console.error(`mobile/packages/contract is out of date (${[...changed, ...stale].join(', ')}). Run: pnpm contract:sync`)
    process.exit(1)
  }
  console.log('Contract copy is up to date.')
} else {
  fs.mkdirSync(to, { recursive: true })
  for (const f of changed) fs.writeFileSync(path.join(to, f), expected.get(f))
  for (const f of stale) fs.rmSync(path.join(to, f))
  console.log(changed.length || stale.length ? `Updated ${[...changed, ...stale].join(', ')}` : 'Contract copy is up to date.')
}
