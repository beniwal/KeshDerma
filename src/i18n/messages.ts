import type { Locale } from './config'

import enCommon from '@/messages/en/common.json'
import enHome from '@/messages/en/home.json'
import enPages from '@/messages/en/pages.json'
import enContent from '@/messages/en/content.json'
import enBlog from '@/messages/en/blog.json'
import enBooking from '@/messages/en/booking.json'
import enFeedback from '@/messages/en/feedback.json'
import enPayments from '@/messages/en/payments.json'

import hiCommon from '@/messages/hi/common.json'
import hiHome from '@/messages/hi/home.json'
import hiPages from '@/messages/hi/pages.json'
import hiContent from '@/messages/hi/content.json'
import hiBlog from '@/messages/hi/blog.json'
import hiBooking from '@/messages/hi/booking.json'
import hiFeedback from '@/messages/hi/feedback.json'
import hiPayments from '@/messages/hi/payments.json'

/**
 * The message files as shipped: the default website text. Text edited in admin is laid over these
 * (see src/i18n/dictionaries.ts and src/lib/site-text). Messages are split into namespaces (one
 * JSON file per area) so features can be translated independently. English is the source of
 * truth for the shape; Hindi must match it.
 */
const en = {
  common: enCommon,
  home: enHome,
  pages: enPages,
  content: enContent,
  blog: enBlog,
  booking: enBooking,
  feedback: enFeedback,
  payments: enPayments,
}

export type Dictionary = typeof en

const hi: Dictionary = {
  common: hiCommon,
  home: hiHome,
  pages: hiPages,
  content: hiContent,
  blog: hiBlog,
  booking: hiBooking,
  feedback: hiFeedback,
  payments: hiPayments,
}

export const baseMessages: Record<Locale, Dictionary> = { en, hi }
