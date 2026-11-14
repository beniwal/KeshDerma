import 'server-only'
import { serviceDb } from '@/lib/supabase/clients'
import type { Json } from '@/lib/supabase/database.types'
import type { StaffUser } from '@/lib/auth/staff'

/**
 * Record who changed what. Written with the service role so staff cannot forge or delete entries.
 * Failures are logged, never thrown: auditing must not break the action it records.
 */
export async function audit(
  actor: Pick<StaffUser, 'id' | 'email'> | null,
  action: string,
  entity: string,
  entityId: string | null,
  change: { before?: unknown; after?: unknown } = {},
): Promise<void> {
  const { error } = await serviceDb()
    .from('audit_log')
    .insert({
      actor_id: actor?.id ?? null,
      actor_email: actor?.email ?? 'system',
      action,
      entity,
      entity_id: entityId,
      before: (change.before ?? null) as Json,
      after: (change.after ?? null) as Json,
    })
  if (error) console.error('[audit] failed to record', action, entity, entityId, error.message)
}
