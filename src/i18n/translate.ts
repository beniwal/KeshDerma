/**
 * Tiny, dependency-free translation helpers usable on server and client.
 * Strings may contain {placeholders}: format("Hello {name}", { name: "Asha" }).
 */
export type Vars = Record<string, string | number>

export function format(template: string, vars?: Vars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m))
}

/** Pick singular/plural variants written as "one|other". */
export function plural(template: string, count: number, vars?: Vars): string {
  const [one, other = one] = template.split('|')
  return format(count === 1 ? one : other, { count, ...vars })
}
