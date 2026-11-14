'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/components/ui/cn'

type Item = { key: string; href: string; label: string; brand?: 'kesh' | 'derma' }

/** Desktop navigation. Highlights the active section when `highlight` is set. */
export function NavLinks({ items, highlight = false }: { items: Item[]; highlight?: boolean }) {
  return (
    <ul className="flex items-center gap-0.5">
      {items.map((item) => (
        <li key={item.key}>{highlight ? <ActiveLink item={item} /> : <PlainLink item={item} active={false} />}</li>
      ))}
    </ul>
  )
}

function ActiveLink({ item }: { item: Item }) {
  const pathname = usePathname()
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
  return <PlainLink item={item} active={active} />
}

function PlainLink({ item, active }: { item: Item; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative whitespace-nowrap rounded-full px-3 py-2 text-[0.92rem] font-medium transition-colors',
        active ? 'text-green-900' : 'text-ink/75 hover:text-green-900',
      )}
    >
      {item.brand && (
        <span
          aria-hidden
          className={cn(
            'mr-1.5 inline-block size-1.5 -translate-y-px rounded-full',
            item.brand === 'kesh' ? 'bg-green-600' : 'bg-gold-500',
          )}
        />
      )}
      {item.label}
      {active && <span aria-hidden className="absolute inset-x-3.5 -bottom-0.5 h-[1.5px] rounded bg-gold-500" />}
    </Link>
  )
}
