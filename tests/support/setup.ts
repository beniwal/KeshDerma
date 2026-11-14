/**
 * Vitest setup, run before each test file. src/lib/db/index.ts opens DATA_DIR/keshderma.db as soon
 * as it is imported (the procedures import it for their default connection), so DATA_DIR must point
 * at a throwaway folder first: tests never touch the developer's database or uploads.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keshderma-test-data-'))
process.env.DATA_DIR = dir

afterAll(() => {
  // Close the app connection if this file opened it, then remove the folder.
  const g = globalThis as { keshdermaDb?: { $client: { close(): void } } }
  g.keshdermaDb?.$client.close()
  delete g.keshdermaDb
  fs.rmSync(dir, { recursive: true, force: true })
})
