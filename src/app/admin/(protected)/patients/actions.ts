'use server'
import { forbidden } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { failure, success, str, type ActionState } from '@/lib/admin/action-state'

const schema = z.object({
  name: z.string().min(2, 'Enter a name.').max(80),
  email: z.union([z.literal(''), z.email('Invalid email.').max(120)]),
  locale: z.enum(['en', 'hi']),
  notes: z.string().max(4000),
})

/** Front desk (owner, reception) may edit a patient's contact details and notes. */
export async function updatePatient(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('patients')
  if (user.role !== 'owner' && user.role !== 'reception') forbidden()
  if (!/^[0-9a-f-]{36}$/i.test(id)) return failure('Patient not found.')
  const parsed = schema.safeParse({ name: str(fd, 'name'), email: str(fd, 'email'), locale: str(fd, 'locale') || 'en', notes: str(fd, 'notes') })
  if (!parsed.success) {
    const fe: Record<string, string> = {}
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message
    return failure('Please correct the highlighted fields.', fe)
  }
  const db = serviceDb()
  const { data: before } = await db.from('patients').select('name, email, locale, notes').eq('id', id).maybeSingle()
  if (!before) return failure('Patient not found.')
  const after = { name: parsed.data.name, email: parsed.data.email || null, locale: parsed.data.locale, notes: parsed.data.notes || null }
  const { error } = await db.from('patients').update(after).eq('id', id)
  if (error) return failure(error.message)
  await audit(user, 'patient.update', 'patient', id, { before, after })
  return success('Patient saved.')
}
