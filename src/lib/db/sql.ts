import { sql, type AnyColumn, type SQL } from 'drizzle-orm'

/** JSON list column contains `value`, e.g. listHas(blog_posts.tags, 'hair'). */
export function listHas(column: AnyColumn, value: string): SQL {
  return sql`exists (select 1 from json_each(${column}) where value = ${value})`
}

/** JSON list column shares at least one item with `values`. */
export function listOverlaps(column: AnyColumn, values: string[]): SQL {
  if (!values.length) return sql`0`
  return sql`exists (select 1 from json_each(${column}) where value in (${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )}))`
}

/**
 * Case-insensitive "contains" for search boxes. SQLite's LIKE ignores case for ASCII letters;
 * % and _ typed by the user are matched literally.
 */
export function contains(column: AnyColumn | SQL, text: string): SQL {
  const escaped = text.replace(/[\\%_]/g, (c) => `\\${c}`)
  return sql`${column} like ${`%${escaped}%`} escape '\\'`
}
