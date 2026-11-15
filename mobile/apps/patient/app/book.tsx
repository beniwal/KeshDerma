import { useRef, useState } from 'react'
import { View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { ApiRequestError, formatDateTime, formatINR, newIdempotencyKey } from '@keshderma/shared'
import { Button, Card, ErrorBox, Field, Input, Loading, Screen, Segmented, Switch, T } from '@keshderma/ui'
import type { PatientBookResponse, PaymentChoice, PublicAvailabilityResponse, PublicService } from '@keshderma/contract'
import { api } from '@/api'
import { errorText, useLang } from '@/lang'
import { useAction, useApi } from '@/queries'
import { Slots } from '@/slots'

type Mode = 'in_clinic' | 'video'

/** Book: consultation → (mode) → time → how to pay → book. Online payment opens the secure payment page. */
export default function Book() {
  const params = useLocalSearchParams<{ service?: string }>()
  const router = useRouter()
  const { s, lang } = useLang()
  const services = useApi<PublicService[]>('/api/v1/public/services', { locale: lang }, { open: true })
  const list = services.data?.data ?? []
  const [slug, setSlug] = useState<string | null>(params.service ?? null)
  const service = list.find((x) => x.slug === slug) ?? list[0]
  const [modeChoice, setMode] = useState<Mode | null>(null)
  const mode: Mode = modeChoice && service?.modes.includes(modeChoice) ? modeChoice : (service?.modes[0] ?? 'in_clinic')
  const slots = useApi<PublicAvailabilityResponse>(service ? `/api/v1/public/services/${service.slug}/availability` : null, { locale: lang, days: 21 }, { open: true })
  const [start, setStart] = useState<string | null>(null)
  const payOptions: PaymentChoice[] = service?.payment_modes[mode] ?? ['at_clinic']
  const [paymentChoice, setPayment] = useState<PaymentChoice | null>(null)
  const payment: PaymentChoice = paymentChoice && payOptions.includes(paymentChoice) ? paymentChoice : payOptions[0]
  const [concern, setConcern] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The same booking retried after a dropped connection keeps its key, so it can't book twice.
  const attempt = useRef<{ body: string; key: string } | null>(null)

  const book = useAction(
    (body: Record<string, unknown>) => {
      const serialized = JSON.stringify(body)
      if (attempt.current?.body !== serialized) attempt.current = { body: serialized, key: newIdempotencyKey() }
      return api.post<PatientBookResponse>('/api/v1/patient/appointments', body, { idempotencyKey: attempt.current.key })
    },
    ['/api/v1/patient/appointments'],
  )

  function submit() {
    if (!service || !start) return
    if (!consent) return setError(s.book.consentNeeded)
    setError(null)
    book.mutate(
      { service: service.slug, mode, start, payment, concern: concern.trim() || undefined, consent: true },
      {
        onSuccess: async (r) => {
          const id = r.data.appointment_id
          if (r.data.pay_url) await WebBrowser.openBrowserAsync(r.data.pay_url)
          router.replace({ pathname: '/appointment/[id]', params: { id, paying: r.data.pay_url ? '1' : '0' } })
        },
        onError: (e) => {
          setError(errorText(e, s, lang))
          if (e instanceof ApiRequestError && e.code === 'slot_taken') {
            setStart(null)
            void slots.refetch()
          }
        },
      },
    )
  }

  if (services.isLoading) return <Loading />
  if (services.error) return <Screen><ErrorBox error={services.error} onRetry={services.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /></Screen>
  if (!service) return <Screen><T>{s.book.none}</T></Screen>

  return (
    <Screen>
      <Card title={s.book.service}>
        <Segmented
          value={service.slug}
          onChange={(v) => {
            setSlug(v)
            setStart(null)
          }}
          options={list.map((x) => ({ value: x.slug, label: x.name }))}
        />
        {service.description ? <T variant="small" style={{ marginTop: 8 }}>{service.description}</T> : null}
        <T variant="strong" style={{ marginTop: 8 }}>{`${s.common.minutes(service.duration_min)} · ${service.fee_paise ? formatINR(service.fee_paise) : s.common.free}`}</T>
      </Card>

      {service.modes.length > 1 ? (
        <Field label={s.book.mode}>
          <Segmented<Mode> value={mode} onChange={setMode} options={service.modes.map((m) => ({ value: m, label: m === 'video' ? s.book.video : s.book.inClinic }))} />
        </Field>
      ) : null}

      <Card title={s.book.time}>
        {slots.isLoading ? <Loading /> : slots.error ? <ErrorBox error={slots.error} onRetry={slots.refetch} retryLabel={s.common.tryAgain} fallback={s.common.error} /> : slots.data ? (
          <Slots key={service.slug} days={slots.data.data.days} selected={start} onSelect={setStart} />
        ) : null}
        <T variant="small" style={{ marginTop: 10 }}>{s.common.tz}</T>
      </Card>

      {start ? (
        <>
          <Card title={s.book.pay}>
            {payOptions.map((p) => (
              <View key={p} style={{ marginBottom: 6 }}>
                <Switch label={p === 'online' ? s.book.payOnline : s.book.payAtClinic} value={payment === p} onChange={() => setPayment(p)} />
                <T variant="small" style={{ marginLeft: 32 }}>{p === 'online' ? s.book.payOnlineHint : s.book.payAtClinicHint}</T>
              </View>
            ))}
          </Card>
          <Field label={s.book.concern}>
            <Input value={concern} onChangeText={setConcern} placeholder={s.book.concernPlaceholder} multiline maxLength={1000} />
          </Field>
          <Switch label={s.book.consent} value={consent} onChange={setConsent} />
          <T variant="strong">{formatDateTime(start, undefined, lang)}</T>
          {error ? <ErrorBox error={{ message: error }} /> : null}
          <Button title={payment === 'online' ? s.book.confirmPay : s.book.confirm} onPress={submit} loading={book.isPending} />
        </>
      ) : error ? (
        <ErrorBox error={{ message: error }} />
      ) : null}
    </Screen>
  )
}
