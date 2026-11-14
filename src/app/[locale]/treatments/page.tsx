import type { Metadata } from 'next'
import { ContentIndex, contentIndexMetadata } from '@/components/content/ContentIndex'

export function generateMetadata(): Promise<Metadata> {
  return contentIndexMetadata('treatment')
}

export default function TreatmentsPage() {
  return <ContentIndex kind="treatment" />
}
