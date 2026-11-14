/**
 * Errors from the database layer.
 *
 * - DbError: a rule in ./procedures.ts refused the operation. `message` names the rule
 *   (e.g. "service_not_found", "hold_expired", "refund_exceeds_payment").
 * - SQLite constraint errors (better-sqlite3's SqliteError) for unique keys, CHECKs and the
 *   no-overlap trigger. Use the helpers below rather than matching messages by hand.
 */
export type DbErrorCode = 'not_found' | 'invalid'

export class DbError extends Error {
  constructor(
    readonly code: DbErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'DbError'
  }
}

function sqliteCode(e: unknown): string {
  return typeof e === 'object' && e !== null && 'code' in e && typeof e.code === 'string' ? e.code : ''
}

/** The slot overlaps a live booking for the same doctor (the appointments_no_overlap trigger). */
export function isSlotTaken(e: unknown): boolean {
  return e instanceof Error && e.message.includes('appointments_no_overlap')
}

/** A unique key or primary key already exists. */
export function isUniqueViolation(e: unknown): boolean {
  const code = sqliteCode(e)
  return code === 'SQLITE_CONSTRAINT_UNIQUE' || code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
}

/** A CHECK constraint refused the row, optionally a specific one by name. */
export function isCheckViolation(e: unknown, name?: string): boolean {
  return sqliteCode(e) === 'SQLITE_CONSTRAINT_CHECK' && (!name || (e as Error).message.includes(name))
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
