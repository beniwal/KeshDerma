import 'server-only'
import { openDatabase, type DB } from './connection'

// One connection per process, reused across hot reloads in development.
const globalForDb = globalThis as unknown as { keshdermaDb?: DB }

export const db: DB = globalForDb.keshdermaDb ?? openDatabase()
if (process.env.NODE_ENV !== 'production') globalForDb.keshdermaDb = db

export * from './schema'
