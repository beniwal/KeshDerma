'use server'
import { requireRole } from '@/lib/auth/staff'
import { audit } from '@/lib/audit'
import { retryNotification } from '@/lib/notify'
import { failure, success, type ActionState } from '@/lib/admin/action-state'

/** Re-send a failed WhatsApp message with its original template, parameters and button. */
export async function retryMessage(id: string): Promise<ActionState> {
  const user = await requireRole('notifications')
  if (user.role === 'doctor') return failure('Ask the front desk to resend messages.')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return failure('Message not found.')
  const ok = await retryNotification(id)
  await audit(user, 'notification.retry', 'notification', id, { after: { ok } })
  return ok ? success('Sent again.') : failure('Could not resend. Check the error and the WhatsApp settings.')
}
