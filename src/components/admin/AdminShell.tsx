'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bell,
  BookOpen,
  CalendarDays,
  Clock,
  Images,
  Inbox,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareQuote,
  Settings,
  Stethoscope,
  Users,
  Wallet,
  UserRound,
  Type,
  ExternalLink,
  X,
} from 'lucide-react'
import { cn } from '@/components/ui/cn'
import { Emblem, Wordmark } from '@/components/ui/brand'
import type { AdminNavItem } from './nav'
import { NAV_GROUP_LABELS } from './nav'

const ICONS = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  users: Users,
  clock: Clock,
  stethoscope: Stethoscope,
  wallet: Wallet,
  inbox: Inbox,
  book: BookOpen,
  quote: MessageSquareQuote,
  images: Images,
  bell: Bell,
  settings: Settings,
  layers: Layers,
  doctor: UserRound,
  text: Type,
} as const

function isActive(pathname: string, href: string) {
  return href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`)
}

function NavList({ items, onNavigate }: { items: AdminNavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname()
  const groups = (['front', 'content', 'system'] as const)
    .map((g) => ({ g, items: items.filter((i) => i.group === g) }))
    .filter((x) => x.items.length)
  return (
    <nav className="space-y-6" aria-label="Admin">
      {groups.map(({ g, items: groupItems }) => (
        <div key={g}>
          <p className="mb-2 px-3 text-[0.68rem] font-semibold tracking-[0.18em] text-white/45 uppercase">{NAV_GROUP_LABELS[g]}</p>
          <ul className="space-y-0.5">
            {groupItems.map((item) => {
              const Icon = ICONS[item.icon]
              const active = isActive(pathname, item.href)
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2 text-[0.92rem] transition-colors',
                      active ? 'bg-white/12 font-semibold text-white' : 'text-white/75 hover:bg-white/6 hover:text-white',
                    )}
                  >
                    <Icon className={cn('size-[18px]', active ? 'text-gold-400' : 'text-white/55')} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function AdminShell({
  items,
  user,
  signOutAction,
  children,
}: {
  items: AdminNavItem[]
  user: { fullName: string; email: string; role: string }
  signOutAction: () => Promise<void>
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pathname = usePathname()
  const mobileItems = items.filter((i) => i.mobile).slice(0, 3)

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (menuOpen && !d.open) d.showModal()
    if (!menuOpen && d.open) d.close()
  }, [menuOpen])

  const userBlock = (
    <div className="border-t border-white/10 p-4">
      <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
      <p className="truncate text-xs text-white/55">
        {user.email} · <span className="capitalize">{user.role}</span>
      </p>
      <div className="mt-3 flex gap-2">
        <a
          href="/en"
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-white/15 text-xs font-semibold text-white/80 hover:border-white/40"
        >
          <ExternalLink className="size-3.5" aria-hidden /> View site
        </a>
        <form action={signOutAction} className="flex-1">
          <button className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-white/15 text-xs font-semibold text-white/80 hover:border-white/40">
            <LogOut className="size-3.5" aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </div>
  )

  const brand = (
    <Link href="/admin" className="flex items-center gap-2.5 px-4 py-5">
      <span className="rounded-full bg-white p-1">
        <Emblem size={34} />
      </span>
      <Wordmark inverted size="sm" showClinic={false} />
      <span className="rounded-full bg-gold-500/20 px-2 py-0.5 text-[0.6rem] font-bold tracking-widest text-gold-400 uppercase">Admin</span>
    </Link>
  )

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-green-950 lg:flex">
        {brand}
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          <NavList items={items} />
        </div>
        {userBlock}
      </aside>

      {/* Phone / tablet top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <Link href="/admin" className="flex items-center gap-2">
          <Emblem size={32} />
          <Wordmark size="sm" showClinic={false} />
        </Link>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="flex size-10 items-center justify-center rounded-full border border-line"
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </header>

      <dialog
        ref={dialogRef}
        onClose={() => setMenuOpen(false)}
        className="m-0 h-dvh max-h-none w-[85%] max-w-xs bg-green-950 p-0 backdrop:bg-black/40 lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between pr-3">
            {brand}
            <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="rounded-full p-2 text-white/80">
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3 pb-6">
            <NavList items={items} onNavigate={() => setMenuOpen(false)} />
          </div>
          {userBlock}
        </div>
      </dialog>

      <div className="min-w-0 pb-24 lg:pb-0">
        <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">{children}</div>
      </div>

      {/* Phone bottom tabs */}
      <nav
        aria-label="Quick"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobileItems.map((item) => {
          const Icon = ICONS[item.icon]
          const active = isActive(pathname, item.href)
          return (
            <Link
              key={item.key}
              href={item.href}
              className={cn('flex flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold', active ? 'text-green-800' : 'text-muted')}
            >
              <Icon className="size-5" aria-hidden />
              {item.label.split(' ')[0]}
            </Link>
          )
        })}
        <button type="button" onClick={() => setMenuOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold text-muted">
          <Menu className="size-5" aria-hidden />
          More
        </button>
      </nav>
    </div>
  )
}
