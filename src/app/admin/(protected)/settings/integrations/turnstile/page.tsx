import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { envIntegration, getTurnstileConfig, readStoredIntegration, secretStatus, turnstileConfigured } from '@/lib/integration-settings'
import { TurnstileForm } from '../forms'
import { BackLink } from '../BackLink'

export const metadata: Metadata = { title: 'Spam protection' }
export const instant = false

export default async function TurnstileSettingsPage() {
  await requireRole('settings')
  const plain = (await readStoredIntegration('turnstile')) ?? envIntegration('turnstile')
  const config = await getTurnstileConfig()
  return (
    <>
      <BackLink />
      <TurnstileForm values={{ siteKey: plain.siteKey }} secrets={await secretStatus('turnstile')} source={config.source} active={await turnstileConfigured(config)} />
    </>
  )
}
