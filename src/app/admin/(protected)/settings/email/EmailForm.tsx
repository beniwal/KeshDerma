'use client'
import { useActionState } from 'react'
import { saveEmail, testEmail } from './actions'
import { Card, Checkbox, Chip, Field, FormNotice, Input, Select } from '@/components/admin/ui'
import { SubmitButton } from '@/components/admin/client'
import { initialActionState } from '@/lib/admin/action-state'

export type EmailFormValues = {
  host: string
  port: number
  secure: boolean
  user: string
  fromName: string
  fromAddress: string
  receptionEmail: string
}

export function EmailForm({
  values,
  hasPassword,
  envPassword,
  passwordUnreadable,
  source,
  active,
  disabled,
}: {
  values: EmailFormValues
  hasPassword: boolean
  /** Nothing saved yet and SMTP_PASSWORD is set: an empty field keeps it. */
  envPassword: boolean
  passwordUnreadable: boolean
  source: 'admin' | 'env'
  active: boolean
  disabled: boolean
}) {
  const [saved, save] = useActionState(saveEmail, initialActionState)
  const [tested, test] = useActionState(testEmail, initialActionState)
  const fe = { ...tested.fieldErrors, ...saved.fieldErrors }

  return (
    <form action={save} className="space-y-6">
      <Card
        title="SMTP server"
        actions={<Chip tone={active ? 'green' : 'gold'}>{active ? 'sending' : disabled ? 'turned off on this server' : 'not set up'}</Chip>}
      >
        {source === 'env' && (
          <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
            Nothing is saved here yet{active ? ', so emails use the server’s SMTP_* settings' : ''}. Once you save, these settings are used instead.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-[2fr_1fr_1.4fr]">
          <Field label="SMTP server" name="host" error={fe.host} hint="Gmail: smtp.gmail.com. Leave empty to turn email off.">
            <Input name="host" defaultValue={values.host} placeholder="smtp.gmail.com" autoComplete="off" />
          </Field>
          <Field label="Port" name="port" error={fe.port} hint="587 or 465.">
            <Input name="port" type="number" min={1} max={65535} defaultValue={values.port} />
          </Field>
          <Field label="Security" name="secure" error={fe.secure}>
            <Select name="secure" defaultValue={values.secure ? 'tls' : 'starttls'}>
              <option value="starttls">STARTTLS (port 587)</option>
              <option value="tls">SSL/TLS (port 465)</option>
            </Select>
          </Field>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Username" name="user" error={fe.user} hint="Usually the full email address.">
            <Input name="user" defaultValue={values.user} placeholder="clinic@gmail.com" autoComplete="off" />
          </Field>
          <Field
            label="Password"
            name="password"
            error={fe.password}
            hint={
              passwordUnreadable
                ? 'The saved password can’t be read any more. Enter it again.'
                : hasPassword
                  ? 'A password is saved. Leave empty to keep it.'
                  : envPassword
                    ? 'Leave empty to keep the password from the server’s SMTP_PASSWORD.'
                  : 'With Gmail, use an app password (16 letters), not your normal password.'
            }
          >
            <Input name="password" type="password" placeholder={hasPassword && !passwordUnreadable ? '••••••••••••••••' : ''} autoComplete="new-password" />
          </Field>
        </div>
        {hasPassword && <Checkbox name="clearPassword" label="Remove the saved password" className="mt-3" />}
        <p className="mt-4 text-xs text-muted">
          Gmail: turn on 2-Step Verification for the account, then create an app password at myaccount.google.com/apppasswords. The password is stored encrypted and is
          never shown again.
        </p>
      </Card>

      <Card title="Sender and staff alerts">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="From name" name="fromName" error={fe.fromName}>
            <Input name="fromName" defaultValue={values.fromName} placeholder="KeshDerma Clinic" />
          </Field>
          <Field label="From address" name="fromAddress" error={fe.fromAddress} hint="Empty: the username. Gmail sends only from the account’s own address.">
            <Input name="fromAddress" type="email" defaultValue={values.fromAddress} />
          </Field>
          <Field label="Reception email" name="receptionEmail" error={fe.receptionEmail} hint="Gets booking alerts and call-back requests. Empty: none.">
            <Input name="receptionEmail" type="email" defaultValue={values.receptionEmail} />
          </Field>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>Save email settings</SubmitButton>
        <SubmitButton variant="light" formAction={test} pendingLabel="Sending…">
          Send test email
        </SubmitButton>
        <div className="min-w-60 flex-1 space-y-2">
          <FormNotice state={saved} />
          <FormNotice state={tested} />
        </div>
      </div>
    </form>
  )
}
