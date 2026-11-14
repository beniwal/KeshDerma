import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from './cn'

type Variant = 'primary' | 'outline' | 'ghost' | 'gold' | 'light' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,color,border-color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap'

const variants: Record<Variant, string> = {
  // Solid forest green: the main call to action.
  primary: 'bg-green-700 text-white shadow-soft hover:bg-green-800 hover:shadow-lift',
  // The screenshot style: ink outline pill with an arrow.
  outline: 'border-[1.5px] border-ink bg-transparent text-ink hover:bg-ink hover:text-white',
  // Text link with a sliding arrow.
  ghost: 'px-0! text-green-800 hover:text-green-950 underline-offset-4 hover:underline',
  gold: 'bg-gold-500 text-green-950 hover:bg-gold-400 shadow-soft',
  light: 'bg-white text-green-900 border border-line hover:border-green-700 hover:text-green-800',
  danger: 'bg-danger text-white hover:brightness-110',
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-6 text-[0.95rem]',
  lg: 'h-13 px-8 text-base',
}

type CommonProps = {
  variant?: Variant
  size?: Size
  arrow?: boolean
  icon?: ReactNode
  className?: string
  children: ReactNode
}

function Inner({ icon, arrow, children }: Pick<CommonProps, 'icon' | 'arrow' | 'children'>) {
  return (
    <>
      {icon}
      <span>{children}</span>
      {arrow && <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />}
    </>
  )
}

/** Link styled as a button. External links open in a new tab. */
export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  arrow,
  icon,
  className,
  children,
  external,
  ...rest
}: CommonProps & { href: string; external?: boolean } & Omit<ComponentProps<'a'>, 'href' | 'className' | 'children'>) {
  const cls = cn('group', base, variants[variant], sizes[size], className)
  if (external || /^(https?:|tel:|mailto:)/.test(href)) {
    const isWeb = /^https?:/.test(href)
    return (
      <a href={href} className={cls} {...(isWeb ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>
        <Inner icon={icon} arrow={arrow}>
          {children}
        </Inner>
      </a>
    )
  }
  return (
    <Link href={href} className={cls} {...rest}>
      <Inner icon={icon} arrow={arrow}>
        {children}
      </Inner>
    </Link>
  )
}

export function Button({
  variant = 'primary',
  size = 'md',
  arrow,
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: CommonProps & Omit<ComponentProps<'button'>, 'className' | 'children'>) {
  return (
    <button type={type} className={cn('group', base, variants[variant], sizes[size], className)} {...rest}>
      <Inner icon={icon} arrow={arrow}>
        {children}
      </Inner>
    </button>
  )
}
