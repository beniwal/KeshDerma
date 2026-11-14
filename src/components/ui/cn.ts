/**
 * Join class names, skipping falsy values, and resolve conflicts for common utility groups
 * so later classes override earlier ones (e.g. a component's `h-11` overridden by `h-9`).
 * A tiny, dependency-free subset of what tailwind-merge does, limited to groups we override.
 */
const GROUPS: [RegExp, string][] = [
  [/^h-/, 'h'],
  [/^w-/, 'w'],
  [/^min-w-/, 'min-w'],
  [/^max-w-/, 'max-w'],
  [/^min-h-/, 'min-h'],
  [/^px-/, 'px'],
  [/^py-/, 'py'],
  [/^pl-/, 'pl'],
  [/^pr-/, 'pr'],
  [/^pt-/, 'pt'],
  [/^pb-/, 'pb'],
  [/^gap-/, 'gap'],
  [/^grid-cols-/, 'grid-cols'],
  [/^grid-rows-/, 'grid-rows'],
  [/^col-span-/, 'col-span'],
  [/^rounded(-|$)/, 'rounded'],
  [/^text-(xs|sm|base|lg|\d?xl|\[[\d.]+(rem|px|em)\])$/, 'text-size'],
  [/^text-(left|center|right|justify|start|end)$/, 'text-align'],
  [/^text-(wrap|nowrap|balance|pretty|ellipsis|clip)$/, 'text-wrap'],
  [/^text-([a-z]+(?:-[a-z]+)*(?:-\d{2,3})?(?:\/\d+)?|\[#[0-9a-f]+\])$/i, 'text-color'],
  [/^bg-(?!(?:cover|contain|auto|center|top|bottom|left|right|fixed|local|scroll|none)$)(?!(?:repeat|no-repeat|clip|origin|blend|gradient|linear|radial|conic|position|size)\b)([a-z]+(?:-[a-z]+)*(?:-\d{2,3})?(?:\/\d+)?|\[#[0-9a-f]+\])$/i, 'bg-color'],
  [/^border-(?!(?:x|y|t|b|l|r|s|e|solid|dashed|dotted|double|none|hidden|collapse|separate|spacing)\b)([a-z]+(?:-[a-z]+)*(?:-\d{2,3})?(?:\/\d+)?|\[#[0-9a-f]+\])$/i, 'border-color'],
  [/^font-(thin|light|normal|medium|semibold|bold|extrabold)$/, 'font-weight'],
  [/^(block|inline|inline-block|inline-flex|flex|grid|inline-grid|hidden|contents)$/, 'display'],
]

function groupOf(base: string): string | null {
  const b = base.replace(/!$/, '').replace(/^-/, '')
  for (const [re, key] of GROUPS) if (re.test(b)) return key
  return null
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  const classes = parts.filter(Boolean).join(' ').split(/\s+/).filter(Boolean)
  const out: (string | null)[] = []
  const seen = new Map<string, number>()
  for (const cls of classes) {
    const i = cls.lastIndexOf(':')
    const variant = i === -1 ? '' : cls.slice(0, i)
    const group = groupOf(i === -1 ? cls : cls.slice(i + 1))
    if (group) {
      const key = `${variant}|${group}`
      const prev = seen.get(key)
      if (prev !== undefined) out[prev] = null
      seen.set(key, out.length)
    }
    out.push(cls)
  }
  return out.filter(Boolean).join(' ')
}
