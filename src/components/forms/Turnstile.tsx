'use client'
import { useEffect, useRef, useState } from 'react'

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise: Promise<void> | null = null

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SCRIPT_SRC
      s.async = true
      s.defer = true
      s.onload = () => resolve()
      s.onerror = () => {
        scriptPromise = null
        reject(new Error('Turnstile failed to load'))
      }
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

/**
 * Cloudflare Turnstile widget. Renders nothing without a site key (from getTurnstileSiteKey(), set in
 * Admin → Settings → Integrations).
 * The script loads lazily when the widget is about to scroll into view, and the token is written
 * to a hidden input (`name`) so it is submitted with the form. Change `resetKey` after each
 * submission: tokens are single use.
 */
export function Turnstile({
  siteKey,
  name = 'turnstileToken',
  action,
  resetKey,
  language,
}: {
  siteKey: string | null | undefined
  name?: string
  action?: string
  resetKey?: number
  language?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const [token, setToken] = useState('')

  useEffect(() => {
    const el = box.current
    if (!siteKey || !el) return
    let cancelled = false
    const mount = () => {
      loadScript()
        .then(() => {
          if (cancelled || !window.turnstile || widget.current) return
          widget.current = window.turnstile.render(el, {
            sitekey: siteKey,
            action,
            language: language ?? 'auto',
            appearance: 'interaction-only',
            callback: (t: string) => setToken(t),
            'expired-callback': () => setToken(''),
            'error-callback': () => setToken(''),
          })
        })
        .catch((err) => console.warn(err))
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          mount()
        }
      },
      { rootMargin: '300px' },
    )
    io.observe(el)
    return () => {
      cancelled = true
      io.disconnect()
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, action, language])

  useEffect(() => {
    if (resetKey === undefined || !widget.current || !window.turnstile) return
    window.turnstile.reset(widget.current)
    setToken('')
  }, [resetKey])

  if (!siteKey) return null
  return (
    <div>
      <div ref={box} />
      <input type="hidden" name={name} value={token} />
    </div>
  )
}
