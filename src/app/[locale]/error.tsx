'use client'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

const copy = {
  en: { title: 'Something went wrong', body: 'Please try again. If the problem continues, call or WhatsApp us.', retry: 'Try again' },
  hi: { title: 'कुछ गड़बड़ हो गई', body: 'कृपया फिर से प्रयास करें। समस्या बनी रहे तो हमें कॉल या व्हाट्सऐप करें।', retry: 'फिर से प्रयास करें' },
}

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const pathname = usePathname()
  const t = pathname.startsWith('/hi') ? copy.hi : copy.en
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <section className="kd-container flex min-h-[50vh] flex-col items-center justify-center py-20 text-center">
      <h1 className="text-4xl text-green-950">{t.title}</h1>
      <p className="mt-4 max-w-md text-muted">{t.body}</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-8 rounded-full bg-green-700 px-6 py-3 font-semibold text-white"
      >
        {t.retry}
      </button>
    </section>
  )
}
