import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { env } from '@/lib/env'
import { envIntegration, getWhatsAppConfig, readStoredIntegration, secretStatus, whatsappConfigured } from '@/lib/integration-settings'
import { getClinicFresh } from '@/lib/settings'
import { formatPhone } from '@/lib/format'
import { WhatsAppForm } from '../forms'
import { BackLink } from '../BackLink'

export const metadata: Metadata = { title: 'WhatsApp' }
export const instant = false

export default async function WhatsAppSettingsPage() {
  await requireRole('settings')
  // Before anything is saved here, prefill from the WHATSAPP_* variables (without the secrets).
  const plain = readStoredIntegration('whatsapp') ?? envIntegration('whatsapp')
  const config = getWhatsAppConfig()
  const clinic = await getClinicFresh()
  return (
    <>
      <BackLink />
      <WhatsAppForm
        values={{ phoneNumberId: plain.phoneNumberId, verifyToken: plain.verifyToken, templateLang: plain.templateLang, receptionNumber: plain.receptionNumber }}
        secrets={secretStatus('whatsapp')}
        webhookUrl={`${env.siteUrl}/api/whatsapp/webhook`}
        clinicWhatsapp={clinic.whatsapp ? formatPhone(clinic.whatsapp) : ''}
        source={config.source}
        active={whatsappConfigured(config)}
      />
    </>
  )
}
