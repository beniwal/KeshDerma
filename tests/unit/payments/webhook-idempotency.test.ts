import { describe, expect, it } from 'vitest'
import { processOnce, type EventStore } from '@/lib/payments/idempotency'

type Row = { event: string; processedAt: string | null; error: string | null; warnings: string[] }

function memoryStore() {
  const rows = new Map<string, Row>()
  const store: EventStore<{ event: string }> = {
    async insertIfAbsent(id, e) {
      if (rows.has(id)) return false
      rows.set(id, { event: e.event, processedAt: null, error: null, warnings: [] })
      return true
    },
    async processedAt(id) {
      return rows.get(id)?.processedAt ?? null
    },
    async markProcessed(id, warnings) {
      const r = rows.get(id)!
      r.processedAt = new Date().toISOString()
      r.error = null
      r.warnings = warnings
    },
    async markFailed(id, message) {
      rows.get(id)!.error = message
    },
  }
  return { rows, store }
}

describe('webhook idempotency (payment_events keyed by x-razorpay-event-id)', () => {
  it('processes a new event once and treats redeliveries as duplicates', async () => {
    const { rows, store } = memoryStore()
    let calls = 0
    const handle = async () => {
      calls++
      return []
    }
    expect(await processOnce(store, 'evt_1', { event: 'payment.captured' }, handle)).toBe('processed')
    expect(await processOnce(store, 'evt_1', { event: 'payment.captured' }, handle)).toBe('duplicate')
    expect(await processOnce(store, 'evt_1', { event: 'payment.captured' }, handle)).toBe('duplicate')
    expect(calls).toBe(1)
    expect(rows.get('evt_1')?.processedAt).toBeTruthy()
  })

  it('records a processing error, rethrows (→ HTTP 500, Razorpay retries) and succeeds on retry', async () => {
    const { rows, store } = memoryStore()
    let attempt = 0
    const flaky = async () => {
      attempt++
      if (attempt === 1) throw new Error('database unavailable')
      return []
    }
    await expect(processOnce(store, 'evt_2', { event: 'order.paid' }, flaky)).rejects.toThrow('database unavailable')
    expect(rows.get('evt_2')).toMatchObject({ processedAt: null, error: 'database unavailable' })

    expect(await processOnce(store, 'evt_2', { event: 'order.paid' }, flaky)).toBe('processed')
    expect(rows.get('evt_2')).toMatchObject({ error: null })
    expect(rows.get('evt_2')?.processedAt).toBeTruthy()
    expect(await processOnce(store, 'evt_2', { event: 'order.paid' }, flaky)).toBe('duplicate')
    expect(attempt).toBe(2)
  })

  it('keeps non-fatal warnings on a processed event', async () => {
    const { rows, store } = memoryStore()
    await processOnce(store, 'evt_3', { event: 'payment.captured' }, async () => ['confirm_failed: booking stub'])
    expect(rows.get('evt_3')?.warnings).toEqual(['confirm_failed: booking stub'])
  })

  it('distinct event ids for the same payment are each processed (handlers are idempotent)', async () => {
    const { store } = memoryStore()
    const seen: string[] = []
    const handle = async (e: { event: string }) => {
      seen.push(e.event)
      return []
    }
    await processOnce(store, 'evt_a', { event: 'payment.captured' }, handle)
    await processOnce(store, 'evt_b', { event: 'order.paid' }, handle)
    expect(seen).toEqual(['payment.captured', 'order.paid'])
  })

  it('a stored but unfinished event (concurrent delivery) is processed again rather than dropped', async () => {
    const { rows, store } = memoryStore()
    rows.set('evt_4', { event: 'payment.captured', processedAt: null, error: null, warnings: [] })
    let calls = 0
    expect(await processOnce(store, 'evt_4', { event: 'payment.captured' }, async () => (calls++, []))).toBe('processed')
    expect(calls).toBe(1)
  })
})
