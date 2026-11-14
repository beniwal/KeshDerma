'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'

const updateSchema = z.object({
  id: z.uuid(),
  status: z.enum(['new', 'contacted', 'booked', 'closed']),
  assigned_to: z.union([z.uuid(), z.literal('')]),
  notes: z.string().max(4000),
})

export async function updateEnquiry(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('enquiriesEdit')
  const parsed = updateSchema.safeParse({
    id: str(fd, 'id'),
    status: str(fd, 'status'),
    assigned_to: str(fd, 'assigned_to'),
    notes: str(fd, 'notes'),
  })
  if (!parsed.success) return failure('Check the form and try again.')
  const db = serviceDb()
  const { data: before } = await db.from('enquiries').select('status, assigned_to, notes').eq('id', parsed.data.id).single()
  const after = {
    status: parsed.data.status,
    assigned_to: parsed.data.assigned_to || null,
    notes: parsed.data.notes || null,
  }
  const { error } = await db.from('enquiries').update(after).eq('id', parsed.data.id)
  if (error) return failure(error.message)
  await audit(user, 'enquiry.update', 'enquiry', parsed.data.id, { before, after })
  revalidatePath('/admin/enquiries')
  return success('Saved.')
}

/** One-click status change from the list (e.g. "Mark contacted"). */
export async function setEnquiryStatus(fd: FormData): Promise<void> {
  const user = await requireRole('enquiriesEdit')
  const id = z.uuid().parse(str(fd, 'id'))
  const status = z.enum(['new', 'contacted', 'booked', 'closed']).parse(str(fd, 'status'))
  const { error } = await serviceDb().from('enquiries').update({ status }).eq('id', id)
  if (!error) await audit(user, 'enquiry.status', 'enquiry', id, { after: { status } })
  revalidatePath('/admin/enquiries')
}
