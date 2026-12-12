import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { envIntegration, getGoogleConfig, googleCalendarConfigured, googlePlacesConfigured, readStoredIntegration, secretStatus } from '@/lib/integration-settings'
import { GoogleForm } from '../forms'
import { BackLink } from '../BackLink'

export const metadata: Metadata = { title: 'Google' }
export const instant = false

export default async function GoogleSettingsPage() {
  await requireRole('settings')
  const plain = (await readStoredIntegration('google')) ?? envIntegration('google')
  const config = await getGoogleConfig()
  return (
    <>
      <BackLink />
      <GoogleForm
        values={{ serviceAccountEmail: plain.serviceAccountEmail }}
        secrets={await secretStatus('google')}
        source={config.source}
        calendarActive={await googleCalendarConfigured(config)}
        placesActive={await googlePlacesConfigured(config)}
      />
    </>
  )
}
