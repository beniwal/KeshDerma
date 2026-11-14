'use client'
import { useState, useSyncExternalStore } from 'react'
import { Check, Link2, Share2 } from 'lucide-react'
import { WhatsAppIcon } from '@/components/ui/brand-icons'
import { cn } from '@/components/ui/cn'

const noop = () => () => {}
const hasNativeShare = () => typeof navigator.share === 'function'

type Labels = { title: string; whatsapp: string; whatsappLabel: string; copy: string; copied: string; share: string }

/** WhatsApp share (wa.me link, works without JavaScript), copy link and the native share sheet where available. */
export function ShareActions({ url, text, labels, className, compact }: { url: string; text: string; labels: Labels; className?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false)
  // false on the server and during hydration, then the real value: no hydration mismatch.
  const canShare = useSyncExternalStore(noop, hasNativeShare, () => false)
  const pill = 'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors'

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      const input = document.createElement('input')
      input.value = url
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      input.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className={className}>
      <p className="kd-eyebrow mb-3 text-muted">{labels.title}</p>
      <div className={cn('flex flex-wrap gap-2', compact && 'flex-col items-start')}>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={labels.whatsappLabel}
          className={cn(pill, 'border-[#1fa855] bg-[#1fa855] text-white hover:brightness-105')}
        >
          <WhatsAppIcon size={16} /> {labels.whatsapp}
        </a>
        <button type="button" onClick={copy} className={cn(pill, 'border-line-strong bg-paper text-ink hover:border-green-700')}>
          {copied ? <Check aria-hidden className="size-4 text-green-700" /> : <Link2 aria-hidden className="size-4" />}
          <span aria-live="polite">{copied ? labels.copied : labels.copy}</span>
        </button>
        {canShare && (
          <button
            type="button"
            onClick={() => navigator.share({ title: text, url }).catch(() => {})}
            className={cn(pill, 'border-line-strong bg-paper text-ink hover:border-green-700 md:hidden')}
          >
            <Share2 aria-hidden className="size-4" /> {labels.share}
          </button>
        )}
      </div>
    </div>
  )
}
