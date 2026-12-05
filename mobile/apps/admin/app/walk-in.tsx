import { useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ApiRequestError, formatDateTime, formatINR, newIdempotencyKey } from '@keshderma/shared'
import type { AvailabilityResponse, ServiceOption, WalkInResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, Card, ErrorBox, Field, Input, Loading, Screen, Segmented, Switch, T, errorMessage } from '@/ui'
import { SlotPicker } from '@/slots'

/**
 * Walk-in or phone booking by the front desk (paid later, by payment link). Opened from an enquiry, it
 * arrives with the caller's name and phone filled in and marks the enquiry booked.
 */
export default function WalkIn() {
  const router = useRouter()
  const params = useLocalSearchParams<{ name?: string; phone?: string; enquiry?: string }>()
  const services = useApi<ServiceOption[]>(`${STAFF}/services`)
  const active = (services.data?.data ?? []).filter((s) => s.active)
  const [slug, setSlug] = useState<string | null>(null)
  const service = active.find((s) => s.slug === slug) ?? active[0]
  const [mode, setMode] = useState<'in_clinic' | 'video'>('in_clinic')
  const slots = useApi<AvailabilityResponse>(service ? `${STAFF}/availability` : null, { service: service?.slug, days: 30 })
  const [start, setStart] = useState<string | null>(null)
  const [name, setName] = useState(params.name ?? '')
  const [phone, setPhone] = useState(params.phone ?? '')
  const [email, setEmail] = useState('')
  const [concern, setConcern] = useState('')
  const [source, setSource] = useState<'walk_in' | 'phone'>(params.enquiry ? 'phone' : 'walk_in')
  const [locale, setLocale] = useState<'en' | 'hi'>('en')
  const [arrived, setArrived] = useState(!params.enquiry)
  const [notify, setNotify] = useState(true)
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  // One key per filled-in form, so a retry after a dropped connection can't book twice.
  const idempotencyKey = useMemo(() => newIdempotencyKey(), [])

  const book = useAction(
    () =>
      api.post<WalkInResponse>(
        `${STAFF}/appointments`,
        {
          service: service!.slug,
          mode,
          start,
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          concern: concern.trim() || null,
          source,
          locale,
          enquiry_id: params.enquiry ?? null,
          notify,
          arrived: source === 'walk_in' && arrived,
        },
        { idempotencyKey },
      ),
    [`${STAFF}/appointments`, `${STAFF}/dashboard`, `${STAFF}/patients`, `${STAFF}/enquiries`],
  )

  function submit() {
    if (!start) return setError('Pick a time first.')
    setError(null)
    setFields({})
    book.mutate(undefined, {
      onSuccess: (r) => router.replace({ pathname: '/appointment/[id]', params: { id: r.data.appointment_id } }),
      onError: (e) => {
        setError(errorMessage(e))
        if (e instanceof ApiRequestError && e.fields) setFields(e.fields)
        if (e instanceof ApiRequestError && e.code === 'slot_taken') {
          setStart(null)
          void slots.refetch()
        }
      },
    })
  }

  if (services.isLoading) return <Loading />
  if (services.error) return <Screen><ErrorBox error={services.error} onRetry={services.refetch} /></Screen>

  return (
    <Screen>
      <Field label="Service">
        <Segmented
          value={service?.slug ?? ''}
          onChange={(v) => {
            setSlug(v)
            setStart(null)
            const next = active.find((s) => s.slug === v)
            if (next && !next.modes.includes(mode)) setMode(next.modes[0])
          }}
          options={active.map((s) => ({ value: s.slug, label: `${s.name} · ${formatINR(s.fee_paise)}` }))}
        />
      </Field>
      {service && service.modes.length > 1 ? (
        <Segmented value={mode} onChange={setMode} options={service.modes.map((m) => ({ value: m, label: m === 'video' ? 'Video' : 'In clinic' }))} />
      ) : null}

      <Card title="Time">
        {slots.isLoading ? <Loading /> : slots.error ? <ErrorBox error={slots.error} onRetry={slots.refetch} /> : slots.data ? (
          <SlotPicker days={slots.data.data.days} selected={start} onSelect={setStart} />
        ) : null}
        {start ? <T variant="strong" style={{ marginTop: 10 }}>{formatDateTime(start)}</T> : null}
      </Card>

      <Card title="Patient">
        <Field label="Name" error={fields.name}>
          <Input value={name} onChangeText={setName} autoCapitalize="words" textContentType="name" />
        </Field>
        <Field label="Mobile" error={fields.phone} hint="10-digit Indian mobile, or +country code">
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" />
        </Field>
        <Field label="Email (optional)" error={fields.email}>
          <Input value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        </Field>
        <Field label="Concern (optional)">
          <Input value={concern} onChangeText={setConcern} multiline maxLength={1000} />
        </Field>
        <Field label="Booked">
          <Segmented value={source} onChange={setSource} options={[{ value: 'walk_in', label: 'At the desk' }, { value: 'phone', label: 'By phone' }]} />
        </Field>
        <Field label="Messages in">
          <Segmented value={locale} onChange={setLocale} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }]} />
        </Field>
        {source === 'walk_in' ? <Switch label="The patient is here now (mark arrived)" value={arrived} onChange={setArrived} /> : null}
        <Switch label="Send the confirmation on WhatsApp/email" value={notify} onChange={setNotify} />
      </Card>

      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button title="Book (pay later)" onPress={submit} loading={book.isPending} disabled={!start} />
    </Screen>
  )
}
