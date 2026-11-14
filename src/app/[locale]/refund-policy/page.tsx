import type { Metadata } from 'next'
import { LegalPage, legalMetadata } from '@/components/marketing/LegalPage'

export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('refunds')
}

export default function RefundPolicyPage() {
  return <LegalPage doc="refunds" />
}
