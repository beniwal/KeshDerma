'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/components/ui/cn'

/** Submit button that shows a pending label while its form's action runs. */
export function SubmitButton({
  children,
  pendingLabel = 'Saving…',
  variant = 'primary',
  className,
  name,
  value,
  formAction,
  confirm,
}: {
  children: ReactNode
  pendingLabel?: string
  variant?: 'primary' | 'outline' | 'danger' | 'light'
  className?: string
  name?: string
  value?: string
  formAction?: (fd: FormData) => void
  /** Ask for confirmation before submitting (destructive actions). */
  confirm?: string
}) {
  const { pending } = useFormStatus()
  const styles = {
    primary: 'bg-green-700 text-white hover:bg-green-800',
    outline: 'border border-ink text-ink hover:bg-ink hover:text-white',
    danger: 'bg-danger text-white hover:brightness-110',
    light: 'border border-line-strong bg-white text-ink hover:border-green-700',
  }[variant]
  return (
    <button
      type="submit"
      name={name}
      value={value}
      formAction={formAction}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault()
      }}
      className={cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors disabled:opacity-60',
        styles,
        className,
      )}
    >
      {pending ? pendingLabel : children}
    </button>
  )
}

/** Modal dialog built on <dialog>. Renders a trigger button and the panel. */
export function Dialog({
  trigger,
  title,
  children,
  triggerClassName,
  wide,
  openOnMount,
}: {
  trigger: ReactNode
  title: ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  triggerClassName?: string
  wide?: boolean
  openOnMount?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(Boolean(openOnMount))
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  const close = () => setOpen(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-line-strong bg-white px-4 text-sm font-semibold hover:border-green-700',
          triggerClassName,
        )}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        onClose={close}
        className={cn(
          'm-auto w-[calc(100%-2rem)] rounded-2xl border border-line bg-white p-0 shadow-lift backdrop:bg-green-950/40',
          wide ? 'max-w-3xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-base font-semibold" style={{ fontFamily: 'var(--font-sans)' }}>
            {title}
          </h2>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1.5 hover:bg-cream">
            <X className="size-4" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto p-5">{open && (typeof children === 'function' ? children(close) : children)}</div>
      </dialog>
    </>
  )
}

/** Copy text to the clipboard with feedback. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
      className="rounded-full border border-line-strong bg-white px-3 py-1 text-xs font-semibold hover:border-green-700"
    >
      {done ? 'Copied' : label}
    </button>
  )
}
