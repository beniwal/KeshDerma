import Link from 'next/link'

export function BackLink() {
  return (
    <Link href="/admin/settings/integrations" className="mb-4 inline-block text-sm font-semibold text-green-800 hover:underline">
      ← All integrations
    </Link>
  )
}
