/**
 * Transactions. SQLite ran one writer at a time, so a read-then-write inside a transaction could not
 * interleave with another. InnoDB runs transactions concurrently: anything a transaction reads and
 * then relies on must be locked with `forUpdate(...)` (SELECT … FOR UPDATE) or written atomically.
 *
 * withTx retries the whole function when MySQL picks it as a deadlock victim or a lock wait times
 * out, so callers must not have side effects (emails, HTTP calls) inside it.
 */
import { is } from 'drizzle-orm'
import { MySqlTransaction } from 'drizzle-orm/mysql-core'
import type { Conn, Tx } from './connection'
import { isRetryableLockError } from './errors'

const ATTEMPTS = 3

export async function withTx<T>(conn: Conn, fn: (tx: Tx) => Promise<T>): Promise<T> {
  // Already inside a transaction: this becomes a savepoint. A deadlock rolls back the whole outer
  // transaction, so only the outermost withTx may retry.
  if (is(conn, MySqlTransaction)) return (conn as Tx).transaction(fn)
  for (let attempt = 1; ; attempt++) {
    try {
      return await conn.transaction(fn)
    } catch (e) {
      if (attempt >= ATTEMPTS || !isRetryableLockError(e)) throw e
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.floor(Math.random() * 30)))
    }
  }
}
