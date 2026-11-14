'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, enquiries } from '@/lib/db'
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
  const before =
    db
      .select({ status: enquiries.status, assigned_to: enquiries.assigned_to, notes: enquiries.notes })
      .from(enquiries)
      .where(eq(enquiries.id, parsed.data.id))
      .get() ?? null
  const after = {
    status: parsed.data.status,
    assigned_to: parsed.data.assigned_to || null,
    notes: parsed.data.notes || null,
  }
  db.update(enquiries).set(after).where(eq(enquiries.id, parsed.data.id)).run()
  await audit(user, 'enquiry.update', 'enquiry', parsed.data.id, { before, after })
  revalidatePath('/admin/enquiries')
  return success('Saved.')
}

/** One-click status change from the list (e.g. "Mark contacted"). */
export async function setEnquiryStatus(fd: FormData): Promise<void> {
  const user = await requireRole('enquiriesEdit')
  const id = z.uuid().parse(str(fd, 'id'))
  const status = z.enum(['new', 'contacted', 'booked', 'closed']).parse(str(fd, 'status'))
  db.update(enquiries).set({ status }).where(eq(enquiries.id, id)).run()
  await audit(user, 'enquiry.status', 'enquiry', id, { after: { status } })
  revalidatePath('/admin/enquiries')
}
