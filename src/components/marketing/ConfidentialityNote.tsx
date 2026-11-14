import { ShieldCheck } from 'lucide-react'
import { cn } from '@/components/ui/cn'

/** "Your privacy matters" reassurance card. */
export function ConfidentialityNote({ title, text, className }: { title: string; text: string; className?: string }) {
  return (
    <aside className={cn('flex gap-4 rounded-[var(--radius-card)] border border-gold-200 bg-gold-50/70 p-5 md:p-6', className)}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-gold-200 bg-white text-gold-700">
        <ShieldCheck aria-hidden className="size-5" strokeWidth={1.7} />
      </span>
      <div>
        <p className="font-semibold text-ink">{title}</p>
        <p className="mt-1 text-[0.95rem] leading-relaxed text-ink/75">{text}</p>
      </div>
    </aside>
  )
}
