import { useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ApiRequestError } from '@keshderma/shared'
import type { PatientDetailResponse } from '@keshderma/contract'
import { api } from '@/api'
import { STAFF, useAction, useApi } from '@/queries'
import { Button, ErrorBox, Field, Input, Loading, Screen, Segmented, errorMessage } from '@/ui'

/** Contact details and notes (owner and reception). */
export default function EditPatient() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const res = useApi<PatientDetailResponse>(`${STAFF}/patients/${id}`)
  if (res.isLoading) return <Loading />
  const patient = res.data?.data.patient
  if (res.error || !patient) return <Screen><ErrorBox error={res.error} onRetry={res.refetch} /></Screen>
  return <PatientForm key={patient.id} patient={patient} />
}

function PatientForm({ patient }: { patient: PatientDetailResponse['patient'] }) {
  const router = useRouter()
  const [form, setForm] = useState({ name: patient.name, email: patient.email ?? '', locale: patient.locale, notes: patient.notes ?? '' })
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const save = useAction(
    () => api.patch<PatientDetailResponse>(`${STAFF}/patients/${patient.id}`, { name: form.name.trim(), email: form.email.trim() || null, locale: form.locale, notes: form.notes.trim() || null }),
    [`${STAFF}/patients`, `${STAFF}/appointments`],
  )
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })

  return (
    <Screen>
      <Field label="Name" error={fields.name}>
        <Input value={form.name} onChangeText={(name) => set({ name })} autoCapitalize="words" />
      </Field>
      <Field label="Email" error={fields.email}>
        <Input value={form.email} onChangeText={(email) => set({ email })} keyboardType="email-address" autoCapitalize="none" />
      </Field>
      <Field label="Messages in">
        <Segmented value={form.locale} onChange={(locale) => set({ locale })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }]} />
      </Field>
      <Field label="Notes (staff only)" error={fields.notes}>
        <Input value={form.notes} onChangeText={(notes) => set({ notes })} multiline maxLength={4000} />
      </Field>
      {error ? <ErrorBox error={{ message: error }} /> : null}
      <Button
        title="Save"
        loading={save.isPending}
        onPress={() =>
          save.mutate(undefined, {
            onSuccess: () => router.back(),
            onError: (e) => {
              setError(errorMessage(e))
              setFields(e instanceof ApiRequestError && e.fields ? e.fields : {})
            },
          })
        }
      />
    </Screen>
  )
}
