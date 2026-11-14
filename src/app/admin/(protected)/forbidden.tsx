import Link from 'next/link'

export default function Forbidden() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <p className="kd-numeral text-6xl text-gold-600">403</p>
      <h1 className="mt-3 text-2xl font-semibold text-green-950">You don&apos;t have access to this section</h1>
      <p className="mt-2 max-w-md text-sm text-muted">Ask the clinic owner to change your role if you need it.</p>
      <Link href="/admin" className="mt-6 rounded-full bg-green-700 px-5 py-2.5 text-sm font-semibold text-white">
        Back to dashboard
      </Link>
    </div>
  )
}
