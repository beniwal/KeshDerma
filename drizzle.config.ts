import { defineConfig } from 'drizzle-kit'

// Generating migrations reads only the schema; DATABASE_URL is needed for `drizzle-kit studio`/`push`.
export default defineConfig({
  dialect: 'mysql',
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'mysql://localhost/keshderma' },
})
