/**
 * Errors from the database layer.
 *
 * - DbError: a rule in ./procedures.ts refused the operation. `message` names the rule
 *   (e.g. "service_not_found", "hold_expired", "refund_exceeds_payment", "appointments_no_overlap").
 * - Database errors for unique keys and CHECKs (mysql2's error, wrapped by Drizzle in a
 *   DrizzleQueryError whose `cause` is the driver error). Use the helpers below rather than
 *   matching messages by hand.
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

/** The message of a refused booking: the slot overlaps a live booking for the same doctor. */
export const SLOT_TAKEN = 'appointments_no_overlap'

/** Server error numbers used here (the same on MariaDB and MySQL unless noted). */
export const ER = {
  DUP_ENTRY: 1062,
  /** MariaDB: "CONSTRAINT `name` failed for `db`.`table`". */
  CONSTRAINT_FAILED: 4025,
  /** MySQL 8: "Check constraint 'name' is violated." */
  CHECK_CONSTRAINT_VIOLATED: 3819,
  LOCK_WAIT_TIMEOUT: 1205,
  LOCK_DEADLOCK: 1213,
} as const

type DriverError = Error & { errno?: number; code?: string; sqlMessage?: string }

/** The mysql2 error behind `e`, unwrapping Drizzle's DrizzleQueryError (and any other `cause`). */
export function driverError(e: unknown): DriverError | undefined {
  for (let cur: unknown = e, depth = 0; cur && depth < 5; cur = (cur as { cause?: unknown }).cause, depth++) {
    if (cur instanceof Error && typeof (cur as DriverError).errno === 'number') return cur as DriverError
  }
  return undefined
}

/** The slot overlaps a live booking for the same doctor (checked in ./procedures.ts). */
export function isSlotTaken(e: unknown): boolean {
  return e instanceof DbError && e.message === SLOT_TAKEN
}

/** A unique key or primary key already exists. */
export function isUniqueViolation(e: unknown): boolean {
  return driverError(e)?.errno === ER.DUP_ENTRY
}

/** A CHECK constraint refused the row, optionally a specific one by name. */
export function isCheckViolation(e: unknown, name?: string): boolean {
  const err = driverError(e)
  if (err?.errno !== ER.CONSTRAINT_FAILED && err?.errno !== ER.CHECK_CONSTRAINT_VIOLATED) return false
  if (!name) return true
  const message = err.sqlMessage ?? err.message
  return message.includes(`\`${name}\``) || message.includes(`'${name}'`)
}

/** A deadlock or lock-wait timeout: the transaction was rolled back and can be retried. */
export function isRetryableLockError(e: unknown): boolean {
  const errno = driverError(e)?.errno
  return errno === ER.LOCK_DEADLOCK || errno === ER.LOCK_WAIT_TIMEOUT
}

export function errorMessage(e: unknown): string {
  return driverError(e)?.message ?? (e instanceof Error ? e.message : String(e))
}
