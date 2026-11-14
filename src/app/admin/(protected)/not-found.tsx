import Link from 'next/link'

export default function AdminNotFound() {
  return (
    <div className="flex min-h-[50dvh] flex-col items-center justify-center px-6 text-center">
      <p className="kd-numeral text-6xl text-gold-600">404</p>
      <h1 className="mt-3 text-2xl font-semibold text-green-950">Not found</h1>
      <p className="mt-2 max-w-md text-sm text-muted">This record may have been deleted, or the link is wrong.</p>
      <Link href="/admin" className="mt-6 rounded-full bg-green-700 px-5 py-2.5 text-sm font-semibold text-white">
        Back to dashboard
      </Link>
    </div>
  )
}
