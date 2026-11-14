import { createElement } from 'react'
import { contentIcon } from '@/components/marketing/icons'

/** Icon for a content page by its stored lucide name; unknown or empty names fall back to a leaf. */
export function ContentIcon({ name, className, strokeWidth = 1.5 }: { name: string | null | undefined; className?: string; strokeWidth?: number }) {
  // The icon is looked up from a fixed module-level map, so it is a stable component reference.
  return createElement(contentIcon(name), { 'aria-hidden': true, className, strokeWidth })
}
