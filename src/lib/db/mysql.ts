/**
 * Small helpers for what SQLite gave for free: MySQL has no RETURNING, and its write results are
 * `[ResultSetHeader, fields]` tuples rather than `{ changes }`.
 */
import type { ResultSetHeader } from 'mysql2'

/**
 * Rows matched by an UPDATE or DELETE (or written by an INSERT). The pool sets FOUND_ROWS, so an
 * update that matches a row but changes nothing still counts it, as SQLite's `changes` did.
 */
export function affectedRows(result: unknown): number {
  const header = (Array.isArray(result) ? result[0] : result) as Partial<ResultSetHeader> | undefined
  return typeof header?.affectedRows === 'number' ? header.affectedRows : 0
}

/** The first row of a select, or undefined (what `.get()` returned on SQLite). */
export function first<T>(rows: T[]): T | undefined {
  return rows[0]
}
