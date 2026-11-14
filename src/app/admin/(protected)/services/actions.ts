'use server'
import { redirect } from 'next/navigation'
import { updateTag } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { audit } from '@/lib/audit'
import { TAGS } from '@/lib/cache-tags'
import { bool, failure, str, type ActionState } from '@/lib/admin/action-state'

const schema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes.').max(80),
  name_en: z.string().min(2, 'English name is required.').max(120),
  name_hi: z.string().max(120),
  description_en: z.string().max(600),
  description_hi: z.string().max(600),
  duration_min: z.coerce.number().int().min(5, '5–240 minutes').max(240, '5–240 minutes'),
  fee_rupees: z.coerce.number().min(0, 'Cannot be negative').max(500000),
  payment_options: z.enum(['online', 'at_clinic', 'both']),
  sac_code: z.string().regex(/^\d{4,8}$/, '4–8 digits'),
  gst_rate: z.coerce.number().min(0).max(28),
  brand: z.enum(['kesh', 'derma', 'both']),
  sort: z.coerce.number().int().min(0).max(999),
})

function parse(fd: FormData) {
  const modes = fd.getAll('modes').map(String).filter((m): m is 'in_clinic' | 'video' => m === 'in_clinic' || m === 'video')
  const parsed = schema.safeParse({
    slug: str(fd, 'slug'),
    name_en: str(fd, 'name_en'),
    name_hi: str(fd, 'name_hi'),
    description_en: str(fd, 'description_en'),
    description_hi: str(fd, 'description_hi'),
    duration_min: str(fd, 'duration_min'),
    fee_rupees: str(fd, 'fee_rupees') || '0',
    payment_options: str(fd, 'payment_options'),
    sac_code: str(fd, 'sac_code') || '999312',
    gst_rate: str(fd, 'gst_rate') || '0',
    brand: str(fd, 'brand'),
    sort: str(fd, 'sort') || '0',
  })
  if (!parsed.success) {
    const fe: Record<string, string> = {}
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message
    return { error: failure('Please correct the highlighted fields.', fe) }
  }
  if (modes.length === 0) return { error: failure('Choose at least one consultation mode.', { modes: 'Pick one or both.' }) }
  const v = parsed.data
  const row = {
    slug: v.slug,
    name: { en: v.name_en, ...(v.name_hi ? { hi: v.name_hi } : {}) },
    description: v.description_en || v.description_hi ? { en: v.description_en, ...(v.description_hi ? { hi: v.description_hi } : {}) } : null,
    duration_min: v.duration_min,
    fee_paise: Math.round(v.fee_rupees * 100),
    modes,
    payment_options: v.payment_options,
    sac_code: v.sac_code,
    gst_rate: v.gst_rate,
    brand: v.brand,
    show_online: bool(fd, 'show_online'),
    active: bool(fd, 'active'),
    sort: v.sort,
  }
  return { row }
}

export async function saveService(id: string | null, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireRole('servicesEdit')
  const p = parse(fd)
  if ('error' in p) return p.error!
  const db = serviceDb()
  if (id) {
    const { data: before } = await db.from('services').select('*').eq('id', id).maybeSingle()
    if (!before) return failure('Service not found.')
    const { error } = await db.from('services').update(p.row).eq('id', id)
    if (error) return failure(error.code === '23505' ? 'Another service already uses that slug.' : error.message, error.code === '23505' ? { slug: 'Already in use' } : undefined)
    await audit(user, 'service.update', 'service', id, { before, after: p.row })
  } else {
    const { data, error } = await db.from('services').insert(p.row).select('id').single()
    if (error) return failure(error.code === '23505' ? 'Another service already uses that slug.' : error.message, error.code === '23505' ? { slug: 'Already in use' } : undefined)
    id = data.id
    await audit(user, 'service.create', 'service', id, { after: p.row })
  }
  updateTag(TAGS.services)
  redirect(`/admin/services?saved=${encodeURIComponent(p.row.slug)}`)
}
