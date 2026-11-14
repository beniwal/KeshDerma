import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { can, getStaff, needsMfa } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { PRIVATE_BUCKET, UploadError, uploadPrivateFile } from '@/lib/storage'
import { audit } from '@/lib/audit'
import type { Database } from '@/lib/supabase/database.types'

type CaseUpdate = Database['public']['Tables']['results_cases']['Update']

/**
 * Upload a before/after photo or the signed consent form for a case, into the private bucket.
 * A route handler rather than a server action because photos and scanned forms are often larger
 * than the 1 MB server-action body limit. Same checks as an admin action: staff session, two-factor
 * where required, the `results` permission, and a same-origin request.
 */
const KINDS = { before: 'before_private_path', after: 'after_private_path', consent: 'consent_doc_path' } as const
type Kind = keyof typeof KINDS

function json(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request, ctx: RouteContext<'/admin/results/[id]/upload'>) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return json(403, { error: 'Cross-site upload refused.' })

  const user = await getStaff()
  if (!user || (await needsMfa(user))) return json(401, { error: 'Your session has expired. Sign in again.' })
  if (!can(user, 'results')) return json(403, { error: 'You do not have access to before/after cases.' })

  const { id } = await ctx.params
  if (!z.uuid().safeParse(id).success) return json(404, { error: 'Unknown case.' })

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return json(400, { error: 'The upload could not be read. Files must be smaller than 10 MB.' })
  }
  const kind = form.get('kind') as Kind
  const file = form.get('file')
  if (!(kind in KINDS)) return json(400, { error: 'Unknown upload type.' })
  if (!(file instanceof File) || file.size === 0) return json(400, { error: 'Choose a file to upload.' })

  const db = serviceDb()
  const { data: row } = await db
    .from('results_cases')
    .select('id, published, consent_withdrawn_at, before_private_path, after_private_path, consent_doc_path')
    .eq('id', id)
    .maybeSingle()
  if (!row) return json(404, { error: 'This case no longer exists.' })
  if (row.consent_withdrawn_at) return json(409, { error: 'Consent was withdrawn for this case, so it is locked.' })
  if (kind !== 'consent' && row.published) return json(409, { error: 'Unpublish the case before replacing its photos.' })
  if (kind !== 'consent' && file.type === 'application/pdf') return json(400, { error: 'Photos must be JPG, PNG, WebP or AVIF images.' })

  let path: string
  try {
    path = await uploadPrivateFile(file, kind === 'consent' ? 'consents' : 'results')
  } catch (err) {
    return json(400, { error: err instanceof UploadError ? err.message : 'Upload failed. Please try again.' })
  }

  const column = KINDS[kind]
  const previous = row[column]
  const patch: CaseUpdate = kind === 'before' ? { before_private_path: path } : kind === 'after' ? { after_private_path: path } : { consent_doc_path: path }
  const { error } = await db.from('results_cases').update(patch).eq('id', id)
  if (error) {
    await db.storage.from(PRIVATE_BUCKET).remove([path])
    return json(500, { error: `Could not save: ${error.message}` })
  }
  if (previous && previous !== path) {
    const { error: rmErr } = await db.storage.from(PRIVATE_BUCKET).remove([previous])
    if (rmErr) console.error('[results] could not delete replaced file', rmErr.message)
  }

  await audit(user, kind === 'consent' ? 'results.consent_form_uploaded' : `results.${kind}_photo_uploaded`, 'results_case', id, {
    before: { [column]: previous },
    after: { [column]: path },
  })
  revalidatePath(`/admin/results/${id}`)
  revalidatePath('/admin/results')
  return json(200, { ok: true })
}
