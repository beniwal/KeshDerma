import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { and, asc, eq } from 'drizzle-orm'
import { db, doctors, services } from '@/lib/db'
import { TAGS } from '@/lib/cache-tags'
import type { Row } from '@/lib/db/types'

export type DoctorRow = Row<'doctors'>
export type ServiceRow = Row<'services'>

/** Active doctors, ordered. Public data, cached until admin edits a doctor. */
export async function getDoctors(): Promise<DoctorRow[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.doctors)
  return db.select().from(doctors).where(eq(doctors.active, true)).orderBy(asc(doctors.sort)).all()
}

/** The lead doctor (first by sort order) used for author boxes and the profile page. */
export async function getPrimaryDoctor(): Promise<DoctorRow | null> {
  const doctors = await getDoctors()
  return doctors[0] ?? null
}

export async function getDoctorById(id: string | null | undefined): Promise<DoctorRow | null> {
  if (!id) return null
  const doctors = await getDoctors()
  return doctors.find((d) => d.id === id) ?? null
}

/** Services bookable online, ordered. */
export async function getServices(): Promise<ServiceRow[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.services)
  return db
    .select()
    .from(services)
    .where(and(eq(services.active, true), eq(services.show_online, true)))
    .orderBy(asc(services.sort))
    .all()
}
