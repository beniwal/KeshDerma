import type { Metadata } from 'next'
import { requireRole } from '@/lib/auth/staff'
import { getBookingSettingsFresh } from '@/lib/settings'
import { BookingPolicyForm } from './BookingPolicyForm'

export const metadata: Metadata = { title: 'Booking policy' }
export const instant = false

export default async function BookingPolicyPage() {
  await requireRole('settings')
  const booking = await getBookingSettingsFresh()
  return <BookingPolicyForm booking={booking} />
}
