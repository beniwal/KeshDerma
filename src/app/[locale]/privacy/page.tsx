import type { Metadata } from 'next'
import { LegalPage, legalMetadata } from '@/components/marketing/LegalPage'

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('privacy')
}

export default function PrivacyPage() {
  return <LegalPage doc="privacy" />
}
