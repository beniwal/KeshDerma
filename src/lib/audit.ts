import 'server-only'
import { db, audit_log } from '@/lib/db'
import type { Json } from '@/lib/db/types'
import type { StaffUser } from '@/lib/auth/staff'

/**
 * Record who changed what. Only server code writes here, so staff cannot forge or delete entries.
 * Failures are logged, never thrown: auditing must not break the action it records.
 */
export async function audit(
  actor: Pick<StaffUser, 'id' | 'email'> | null,
  action: string,
  entity: string,
  entityId: string | null,
  change: { before?: unknown; after?: unknown } = {},
): Promise<void> {
  try {
    db.insert(audit_log)
      .values({
        actor_id: actor?.id ?? null,
        actor_email: actor?.email ?? 'system',
        action,
        entity,
        entity_id: entityId,
        before: (change.before ?? null) as Json,
        after: (change.after ?? null) as Json,
      })
      .run()
  } catch (err) {
    console.error('[audit] failed to record', action, entity, entityId, err instanceof Error ? err.message : err)
  }
}
