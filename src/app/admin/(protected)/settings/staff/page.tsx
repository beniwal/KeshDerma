import type { Metadata } from 'next'
import { asc, desc, eq, sql } from 'drizzle-orm'
import { requireRole } from '@/lib/auth/staff'
import { db, doctors as doctorsTable, staff as staffTable, users } from '@/lib/db'
import { Card, Table, THead, TH, TR, TD, Chip, EmptyState } from '@/components/admin/ui'
import { Dialog } from '@/components/admin/client'
import { tx } from '@/lib/i18n-text'
import { formatDate } from '@/lib/format'
import { listStaffDevices } from '@/lib/auth/app-sessions'
import { resetStaffMfa, revokeStaffDevice } from '../actions'
import { InviteForm, ResendInviteForm, StaffRowForm } from './StaffForms'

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
  // Only what the screen needs from users: never the password hash or two-factor secrets.
  const staff = await db
    .select({
      user_id: staffTable.user_id,
      full_name: staffTable.full_name,
      email: staffTable.email,
      role: staffTable.role,
      doctor_id: staffTable.doctor_id,
      active: staffTable.active,
      last_sign_in_at: users.last_sign_in_at,
      invited: sql<boolean>`${users.password_hash} is null`.mapWith(Boolean),
      mfa_on: sql<boolean>`${users.totp_confirmed_at} is not null`.mapWith(Boolean),
    })
    .from(staffTable)
    .innerJoin(users, eq(users.id, staffTable.user_id))
    .orderBy(desc(staffTable.active), asc(staffTable.full_name))
  const doctors = await db.select({ id: doctorsTable.id, name: doctorsTable.name }).from(doctorsTable).orderBy(asc(doctorsTable.sort))
  const doctorOptions = doctors.map((d) => ({ id: d.id, name: tx(d.name, 'en') }))
  const devices = await listStaffDevices()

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
            {staff.map((s) => (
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
                  {s.last_sign_in_at ? `Last sign-in ${formatDate(s.last_sign_in_at, 'dateTime')}` : s.invited ? 'Invitation sent' : '—'}
                  {s.invited && s.active && <ResendInviteForm userId={s.user_id} />}
                </TD>
                <TD className="text-right">
                  {s.mfa_on ? (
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
            ))}
          </tbody>
        </Table>
      </Card>
      <Card title="Phones signed in to the admin app" padded={false}>
        {devices.length === 0 ? (
          <EmptyState title="No phones signed in yet" description="Staff who sign in to the KeshDerma admin app appear here, so you can sign out a lost or replaced phone." />
        ) : (
          <Table className="rounded-none border-0">
            <THead>
              <tr>
                <TH>Staff member</TH>
                <TH>Phone</TH>
                <TH>Last used</TH>
                <TH className="text-right">
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <tbody>
              {devices.map((d) => (
                <TR key={d.id}>
                  <TD className="font-semibold">{d.staff_name}</TD>
                  <TD className="text-sm">
                    {d.device_name ?? 'Unnamed phone'}
                    <div className="text-xs text-muted">
                      {d.platform === 'ios' ? 'iPhone' : d.platform === 'android' ? 'Android' : 'Other'}
                      {d.app_version && ` · app ${d.app_version}`} · signed in {formatDate(d.created_at, 'date')}
                    </div>
                  </TD>
                  <TD className="text-xs text-muted">{formatDate(d.last_used_at, 'dateTime')}</TD>
                  <TD className="text-right">
                    <form action={revokeStaffDevice}>
                      <input type="hidden" name="session_id" value={d.id} />
                      <button aria-label={`Sign out ${d.device_name ?? 'this phone'} (${d.staff_name})`} className="text-xs font-semibold text-muted underline hover:text-danger">
                        Sign out
                      </button>
                    </form>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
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
