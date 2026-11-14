'use client'
import { useEffect, useRef } from 'react'

/**
 * Thin bar at the top of the viewport that fills as the reader moves through the article.
 * Writes to the DOM directly (no re-render per scroll frame).
 */
export function ReadingProgress({ targetId, label }: { targetId: string; label: string }) {
  const bar = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = document.getElementById(targetId)
    if (!target) return
    let frame = 0
    const update = () => {
      frame = 0
      const rect = target.getBoundingClientRect()
      const total = rect.height - window.innerHeight
      const value = total <= 0 ? (rect.top <= 0 ? 1 : 0) : Math.min(1, Math.max(0, -rect.top / total))
      if (bar.current) bar.current.style.transform = `scaleX(${value})`
      root.current?.setAttribute('aria-valuenow', String(Math.round(value * 100)))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [targetId])

  return (
    <div
      ref={root}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px]"
    >
      <div
        ref={bar}
        className="h-full origin-left bg-gradient-to-r from-green-700 via-green-600 to-gold-500"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  )
}
