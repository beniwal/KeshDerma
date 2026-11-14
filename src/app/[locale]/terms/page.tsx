import type { Metadata } from 'next'
import { LegalPage, legalMetadata } from '@/components/marketing/LegalPage'

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('terms')
}

export default function TermsPage() {
  return <LegalPage doc="terms" />
}
