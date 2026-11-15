import { defineConfig } from 'vitest/config'
import path from 'node:path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      // `server-only` throws outside React Server Components; tests import server modules directly.
      'server-only': path.resolve(import.meta.dirname, 'tests/support/empty.ts'),
      // Only the Next.js compiler provides root params; message templates import the dictionaries.
      'next/root-params': path.resolve(import.meta.dirname, 'tests/support/root-params.ts'),
    },
  },
  test: {
    // Database tests run against a throwaway SQLite file each (tests/support/db.ts): no services needed.
    include: ['tests/unit/**/*.test.ts', 'tests/db/**/*.test.ts'],
    // Points DATA_DIR at a temporary folder before anything opens the app database.
    setupFiles: ['tests/support/setup.ts'],
    environment: 'node',
    testTimeout: 20_000,
  },
})
