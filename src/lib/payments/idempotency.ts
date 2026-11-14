/**
 * Exactly-once-effect processing of provider events, independent of storage (pure; unit tested).
 * - A new event id is stored, then processed.
 * - A stored event that was processed is a duplicate: no work, success.
 * - A stored event whose processing failed (or is still running elsewhere) is processed again;
 *   handlers are idempotent, so a concurrent or repeated run is safe.
 * - A processing error is recorded on the event and rethrown so the provider retries.
 */
export type EventStore<E> = {
  /** Insert the event if its id is new. Returns true when inserted, false when it already existed. */
  insertIfAbsent(id: string, event: E): Promise<boolean>
  /** processed_at of an existing event, or null when not yet processed. */
  processedAt(id: string): Promise<string | null>
  markProcessed(id: string, warnings: string[]): Promise<void>
  markFailed(id: string, message: string): Promise<void>
}

export async function processOnce<E>(
  store: EventStore<E>,
  id: string,
  event: E,
  handle: (event: E) => Promise<string[]>,
): Promise<'processed' | 'duplicate'> {
  const inserted = await store.insertIfAbsent(id, event)
  if (!inserted && (await store.processedAt(id))) return 'duplicate'
  let warnings: string[]
  try {
    warnings = await handle(event)
  } catch (err) {
    await store.markFailed(id, err instanceof Error ? err.message : String(err))
    throw err
  }
  await store.markProcessed(id, warnings)
  return 'processed'
}
