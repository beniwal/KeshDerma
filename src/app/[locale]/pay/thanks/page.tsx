import { Suspense } from 'react'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { getDictionary, getLocale } from '@/i18n/dictionaries'
import { href } from '@/i18n/config'
import { getClinic } from '@/lib/settings'
import { waLink } from '@/lib/phone'
import { ButtonLink } from '@/components/ui/Button'
import { WhatsAppIcon } from '@/components/ui/brand-icons'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getDictionary()
  return { title: t.payments.payPage.thanksTitle, robots: { index: false, follow: false } }
}

/** Where a Razorpay payment link returns the patient (after /api/razorpay/callback verifies it). */
export default function PayThanksPage({ searchParams }: PageProps<'/[locale]/pay/thanks'>) {
  return (
    <section className="kd-container py-14 md:py-20">
      <Suspense fallback={<div className="h-48 max-w-xl animate-pulse rounded-[var(--radius-card)] bg-cream" />}>
        <Thanks searchParams={searchParams} />
      </Suspense>
    </section>
  )
}

async function Thanks({ searchParams }: { searchParams: PageProps<'/[locale]/pay/thanks'>['searchParams'] }) {
  await connection()
  const [sp, locale, dict, clinic] = await Promise.all([searchParams, getLocale(), getDictionary(), getClinic()])
  const t = dict.payments.payPage
  const paid = sp.status === 'paid'
  return (
    <div className="max-w-xl rounded-[var(--radius-card)] border border-line bg-paper p-7 shadow-soft" data-testid={paid ? 'thanks-paid' : 'thanks-failed'}>
      {paid ? <CircleCheck className="size-9 text-green-700" aria-hidden /> : <CircleAlert className="size-9 text-danger" aria-hidden />}
      <h1 className="mt-4 text-[2rem] leading-tight font-medium text-green-950">{paid ? t.thanksTitle : t.thanksFailedTitle}</h1>
      <p className="mt-3 leading-relaxed text-ink/80">{paid ? t.thanksBody : t.thanksFailedBody}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink href={href(locale)}>{t.home}</ButtonLink>
        <ButtonLink href={waLink(clinic.whatsapp)} variant="light" icon={<WhatsAppIcon size={18} className="text-[#1fa855]" />}>
          {t.support}
        </ButtonLink>
      </div>
    </div>
  )
}
