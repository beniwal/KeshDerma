import { sql, type AnyColumn, type SQL } from 'drizzle-orm'

/**
 * Case-insensitive "contains" for search boxes. Free-text columns use utf8mb4_unicode_520_ci, so LIKE
 * also ignores accents; binary-collated columns (ids, slugs) match exactly. % and _ typed by the
 * user are matched literally ("!" is the escape character, so no backslashes reach the database).
 */
export function contains(column: AnyColumn | SQL, text: string): SQL {
  const escaped = text.replace(/[!%_]/g, (c) => `!${c}`)
  return sql`${column} like ${`%${escaped}%`} escape '!'`
}
