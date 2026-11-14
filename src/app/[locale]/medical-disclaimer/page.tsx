import type { Metadata } from 'next'
import { LegalPage, legalMetadata } from '@/components/marketing/LegalPage'

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('disclaimer')
}

export default function MedicalDisclaimerPage() {
  return <LegalPage doc="disclaimer" />
}
