import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { serviceDb } from '@/lib/supabase/clients'
import { Card, Table, THead, TH, TR, TD, Chip } from '@/components/admin/ui'
import { Dialog } from '@/components/admin/client'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { resetStaffMfa } from '../actions'
import { InviteForm, StaffRowForm } from './StaffForms'

export const metadata: Metadata = { title: 'Staff' }
export const instant = false

const ROLE_HELP: Record<string, string> = {
  owner: 'Everything, including settings, refunds and staff.',
  doctor: 'Own schedule and patients, website content, before/after cases.',
  reception: 'Appointments, patients, enquiries, payments and payment links (no refunds).',
  editor: 'Website content and feedback moderation only.',
}

export default async function StaffPage() {
  const me = await requireRole('settings')
  const db = serviceDb()
  const [{ data: staff }, { data: doctors }, users] = await Promise.all([
    db.from('staff').select('*').order('active', { ascending: false }).order('full_name'),
    db.from('doctors').select('id, name').order('sort'),
    db.auth.admin.listUsers({ perPage: 200 }),
  ])
  const authById = new Map((users.data?.users ?? []).map((u) => [u.id, u]))
  // The user listing does not include MFA factors; ask for each staff member's verified factors.
  const factorCounts = new Map(
    await Promise.all(
      (staff ?? []).map(async (s) => {
        const { data } = await db.auth.admin.mfa.listFactors({ userId: s.user_id })
        return [s.user_id, (data?.factors ?? []).filter((f) => f.status === 'verified').length] as const
      }),
    ),
  )
  const doctorOptions = (doctors ?? []).map((d) => ({ id: d.id, name: tx(d.name, 'en') }))

  return (
    <div className="space-y-6">
      <Card title="Team" actions={<Dialog trigger="Invite staff member" title="Invite a staff member">{<InviteForm doctors={doctorOptions} />}</Dialog>} padded={false}>
        <Table className="rounded-none border-0">
          <THead>
            <tr>
              <TH>Name</TH>
              <TH>Role &amp; access</TH>
              <TH>Sign-in</TH>
              <TH className="text-right">Two-factor</TH>
            </tr>
          </THead>
          <tbody>
            {(staff ?? []).map((s) => {
              const auth = authById.get(s.user_id)
              const factors = factorCounts.get(s.user_id) ?? 0
              return (
                <TR key={s.user_id} className={s.active ? '' : 'opacity-60'}>
                  <TD>
                    <div className="font-semibold">{s.full_name}</div>
                    <div className="text-xs text-muted">{s.email}</div>
                    {!s.active && <Chip tone="muted" className="mt-1">deactivated</Chip>}
                  </TD>
                  <TD>
                    <StaffRowForm staff={{ user_id: s.user_id, role: s.role, doctor_id: s.doctor_id, active: s.active }} doctors={doctorOptions} isSelf={s.user_id === me.id} />
                  </TD>
                  <TD className="text-xs text-muted">
                    {auth?.last_sign_in_at ? `Last sign-in ${formatDate(auth.last_sign_in_at, 'dateTime')}` : auth?.invited_at ? 'Invitation sent' : '—'}
                  </TD>
                  <TD className="text-right">
                    {factors > 0 ? (
                      <div className="flex items-center justify-end gap-2">
                        <Chip tone="green">on</Chip>
                        {s.user_id !== me.id && (
                          <form action={resetStaffMfa}>
                            <input type="hidden" name="user_id" value={s.user_id} />
                            <button className="text-xs font-semibold text-muted underline hover:text-danger">Reset</button>
                          </form>
                        )}
                      </div>
                    ) : (
                      <Chip tone={s.role === 'owner' ? 'gold' : 'muted'}>{s.role === 'owner' ? 'required at next sign-in' : 'off'}</Chip>
                    )}
                  </TD>
                </TR>
              )
            })}
          </tbody>
        </Table>
      </Card>
      <Card title="What each role can do">
        <dl className="grid gap-3 text-sm md:grid-cols-2">
          {Object.entries(ROLE_HELP).map(([role, help]) => (
            <div key={role} className="rounded-xl border border-line p-3">
              <dt className="font-semibold capitalize">{role}</dt>
              <dd className="text-muted">{help}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  )
}
