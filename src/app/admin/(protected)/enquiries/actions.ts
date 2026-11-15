'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { ENQUIRY_STATUSES, updateEnquiry as saveEnquiry } from '@/lib/enquiries/admin'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'

const updateSchema = z.object({
  id: z.uuid(),
  status: z.enum(ENQUIRY_STATUSES),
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
  const { id, ...patch } = parsed.data
  const result = await saveEnquiry(user, id, patch)
  if (result === 'not_found') return failure('This enquiry no longer exists.')
  if (result === 'bad_assignee') return failure('Choose an active staff member.')
  revalidatePath('/admin/enquiries')
  return success('Saved.')
}

/** One-click status change from the list (e.g. "Mark contacted"). */
export async function setEnquiryStatus(fd: FormData): Promise<void> {
  const user = await requireRole('enquiriesEdit')
  const id = z.uuid().parse(str(fd, 'id'))
  const status = z.enum(ENQUIRY_STATUSES).parse(str(fd, 'status'))
  await saveEnquiry(user, id, { status })
  revalidatePath('/admin/enquiries')
}
