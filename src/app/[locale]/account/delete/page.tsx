import type { Metadata } from 'next'
import { LegalPage, legalMetadata } from '@/components/marketing/LegalPage'

/** How to delete a patient app account (the app stores require a web page for this). */
export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata('accountDeletion')
}

export default function AccountDeletionPage() {
  return <LegalPage doc="accountDeletion" />
}
