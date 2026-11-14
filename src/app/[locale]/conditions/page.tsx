import type { Metadata } from 'next'
import { ContentIndex, contentIndexMetadata } from '@/components/content/ContentIndex'

export function generateMetadata(): Promise<Metadata> {
  return contentIndexMetadata('condition')
}

export default function ConditionsPage() {
  return <ContentIndex kind="condition" />
}
