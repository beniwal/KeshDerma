'use client'
import { useActionState, type ReactNode } from 'react'
import { saveGoogle, saveTurnstile, saveWhatsApp, testGoogle, testWhatsApp } from './actions'
import { Card, Checkbox, Chip, Field, FormNotice, Input, Textarea } from '@/components/admin/ui'
import { CopyButton, SubmitButton } from '@/components/admin/client'
import { initialActionState, type ActionState } from '@/lib/admin/action-state'
import type { SecretStatus } from '@/lib/integration-settings'

type Common = {
  /** 'env': nothing saved here yet, the server's environment variables are in use. */
  source: 'admin' | 'env'
  active: boolean
}

function SourceNotice({ source, active, vars }: { source: 'admin' | 'env'; active: boolean; vars: string }) {
  if (source !== 'env') return null
  return (
    <p className="mb-4 rounded-xl border border-gold-200 bg-gold-50 px-4 py-2.5 text-sm text-gold-800">
      Nothing is saved here yet{active ? `, so the server’s ${vars} settings are in use` : ''}. Once you save, these settings are used instead. Keys left empty on the
      first save are copied from the server.
    </p>
  )
}

/** A secret input: never shows the saved value; empty keeps it; a checkbox removes it. */
function SecretInput({
  name,
  label,
  status,
  error,
  hint,
  placeholder,
  multiline,
  className,
}: {
  name: string
  label: string
  status: SecretStatus
  error?: string
  hint?: ReactNode
  placeholder?: string
  multiline?: boolean
  className?: string
}) {
  const kept =
    status === 'unreadable'
      ? 'The saved value can’t be read any more (APP_TOKEN_SECRET changed). Enter it again.'
      : status === 'saved'
        ? 'Saved. Leave empty to keep it.'
        : status === 'env'
          ? 'Leave empty to keep the value from the server’s environment.'
          : null
  const shown = status === 'saved' || status === 'env' ? '••••••••••••••••' : placeholder
  return (
    <div className={className}>
      <Field
        label={label}
        name={name}
        error={error}
        hint={
          kept || hint ? (
            <>
              {kept} {hint}
            </>
          ) : undefined
        }
      >
        {multiline ? (
          <Textarea name={name} rows={4} placeholder={shown} autoComplete="off" spellCheck={false} className="font-mono text-xs" />
        ) : (
          <Input name={name} type="password" placeholder={shown} autoComplete="new-password" spellCheck={false} />
        )}
      </Field>
      {status === 'saved' && <Checkbox name={`clear_${name}`} label={`Remove the saved ${label.toLowerCase()}`} className="mt-2" />}
    </div>
  )
}

function Actions({ saveLabel, test, testLabel, states }: { saveLabel: string; test?: (fd: FormData) => void; testLabel?: string; states: ActionState[] }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SubmitButton>{saveLabel}</SubmitButton>
      {test && (
        <SubmitButton variant="light" formAction={test} pendingLabel="Checking…">
          {testLabel}
        </SubmitButton>
      )}
      <div className="min-w-60 flex-1 space-y-2">
        {states.map((s, i) => (
          <FormNotice key={i} state={s} />
        ))}
      </div>
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-28 shrink-0 text-muted">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded bg-cream px-2 py-1 text-xs">{value}</code>
      <CopyButton text={value} />
    </div>
  )
}

// ----------------------------------------------------------------------------- WhatsApp

export function WhatsAppForm({
  values,
  secrets,
  webhookUrl,
  clinicWhatsapp,
  source,
  active,
}: Common & {
  values: { phoneNumberId: string; verifyToken: string; templateLang: string; receptionNumber: string }
  secrets: { token: SecretStatus; appSecret: SecretStatus }
  webhookUrl: string
  clinicWhatsapp: string
}) {
  const [saved, save] = useActionState(saveWhatsApp, initialActionState)
  const [tested, test] = useActionState(testWhatsApp, initialActionState)
  const fe = { ...tested.fieldErrors, ...saved.fieldErrors }

  return (
    <form action={save} className="space-y-6">
      <Card title="WhatsApp Cloud API" actions={<Chip tone={active ? 'green' : 'gold'}>{active ? 'sending' : 'not set up'}</Chip>}>
        <SourceNotice source={source} active={active} vars="WHATSAPP_*" />
        <div className="grid gap-4 md:grid-cols-2">
          <SecretInput
            name="token"
            label="Access token"
            status={secrets.token}
            error={fe.token}
            hint="A permanent token for a system user with the whatsapp_business_messaging permission (Business settings → System users)."
          />
          <Field label="Phone number ID" name="phoneNumberId" error={fe.phoneNumberId} hint="WhatsApp Manager → API setup. A long number, not the phone number.">
            <Input name="phoneNumberId" defaultValue={values.phoneNumberId} inputMode="numeric" autoComplete="off" />
          </Field>
          <SecretInput name="appSecret" label="App secret" status={secrets.appSecret} error={fe.appSecret} hint="Meta app → App settings → Basic. Checks that delivery updates come from Meta." />
          <Field
            label="English template language"
            name="templateLang"
            error={fe.templateLang}
            hint="en, or en_US if the English templates were created as “English (US)”. Hindi templates always use hi."
          >
            <Input name="templateLang" defaultValue={values.templateLang || 'en'} autoComplete="off" />
          </Field>
        </div>
      </Card>

      <Card title="Delivery updates (webhook)">
        <p className="mb-3 text-sm text-muted">
          In the Meta app: WhatsApp → Configuration → Webhook → Edit. Paste the callback URL and the verify token, then subscribe to the <strong>messages</strong> field. Save
          here first, so the verify token is live when Meta checks it.
        </p>
        <CopyRow label="Callback URL" value={webhookUrl} />
        <Field label="Verify token" name="verifyToken" error={fe.verifyToken} hint="Any text you choose. Leave empty to have one made for you." className="mt-4 md:w-1/2">
          <Input name="verifyToken" defaultValue={values.verifyToken} autoComplete="off" spellCheck={false} />
        </Field>
      </Card>

      <Card title="Staff alerts">
        <Field
          label="Reception WhatsApp number"
          name="receptionNumber"
          error={fe.receptionNumber}
          hint={`Gets new bookings, unfinished bookings, cancellations, payments and call-back requests. Empty: the clinic WhatsApp${clinicWhatsapp ? ` (${clinicWhatsapp})` : ''}, except payment alerts, which then go only to the admin app. “Send test message” sends to this number.`}
          className="md:w-1/2"
        >
          <Input name="receptionNumber" type="tel" defaultValue={values.receptionNumber} placeholder="+91 98765 43210" autoComplete="off" />
        </Field>
      </Card>

      <Actions saveLabel="Save WhatsApp settings" test={test} testLabel="Send test message" states={[saved, tested]} />
    </form>
  )
}

// ----------------------------------------------------------------------------- Google

export function GoogleForm({
  values,
  secrets,
  source,
  calendarActive,
  placesActive,
}: Omit<Common, 'active'> & {
  values: { serviceAccountEmail: string }
  secrets: { placesKey: SecretStatus; serviceAccountKey: SecretStatus }
  calendarActive: boolean
  placesActive: boolean
}) {
  const [saved, save] = useActionState(saveGoogle, initialActionState)
  const [tested, test] = useActionState(testGoogle, initialActionState)
  const fe = { ...tested.fieldErrors, ...saved.fieldErrors }

  return (
    <form action={save} className="space-y-6">
      <Card title="Google Calendar" actions={<Chip tone={calendarActive ? 'green' : 'gold'}>{calendarActive ? 'connected' : 'not set up'}</Chip>}>
        <SourceNotice source={source} active={calendarActive || placesActive} vars="GOOGLE_*" />
        <p className="mb-4 text-sm text-muted">
          In Google Cloud: create a service account, add a JSON key, and turn on the Google Calendar API. Share the doctor’s calendar with the service account email (“Make
          changes to events”), then enter the calendar ID under Schedule &amp; holidays.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Service account email" name="serviceAccountEmail" error={fe.serviceAccountEmail} hint="Filled in from the JSON key file if left empty.">
            <Input name="serviceAccountEmail" type="email" defaultValue={values.serviceAccountEmail} placeholder="name@project.iam.gserviceaccount.com" autoComplete="off" />
          </Field>
          <SecretInput
            name="serviceAccountKey"
            label="Private key"
            status={secrets.serviceAccountKey}
            error={fe.serviceAccountKey}
            hint="Paste the whole JSON key file, or just its private_key."
            placeholder={'{ "type": "service_account", … }'}
            multiline
          />
        </div>
      </Card>

      <Card title="Google reviews (Places API)" actions={<Chip tone={placesActive ? 'green' : 'gold'}>{placesActive ? 'connected' : 'not set up'}</Chip>}>
        <p className="mb-4 text-sm text-muted">
          In Google Cloud: turn on “Places API (New)” and create an API key restricted to it. Also enter the Google Place ID under Settings → Clinic. Reviews refresh every 6
          hours.
        </p>
        <SecretInput name="placesKey" label="Places API key" status={secrets.placesKey} error={fe.placesKey} className="md:w-1/2" />
      </Card>

      <Actions saveLabel="Save Google settings" test={test} testLabel="Check connection" states={[saved, tested]} />
    </form>
  )
}

// ----------------------------------------------------------------------------- Turnstile

export function TurnstileForm({ values, secrets, source, active }: Common & { values: { siteKey: string }; secrets: { secretKey: SecretStatus } }) {
  const [saved, save] = useActionState(saveTurnstile, initialActionState)
  const fe = saved.fieldErrors ?? {}

  return (
    <form action={save} className="space-y-6">
      <Card title="Cloudflare Turnstile" actions={<Chip tone={active ? 'green' : 'gold'}>{active ? 'protecting forms' : 'off'}</Chip>}>
        <SourceNotice source={source} active={active} vars="TURNSTILE_*" />
        <p className="mb-4 text-sm text-muted">
          Invisible spam protection on the booking, call-back and feedback forms. In Cloudflare: Turnstile → Add widget, add the website’s domain, mode “Managed”. Both keys
          are needed; with only one, protection stays off.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Site key" name="siteKey" error={fe.siteKey} hint="Public; shown to browsers.">
            <Input name="siteKey" defaultValue={values.siteKey} placeholder="0x4AAAAAAA…" autoComplete="off" spellCheck={false} />
          </Field>
          <SecretInput name="secretKey" label="Secret key" status={secrets.secretKey} error={fe.secretKey} />
        </div>
      </Card>
      <Actions saveLabel="Save Turnstile settings" states={[saved]} />
    </form>
  )
}
