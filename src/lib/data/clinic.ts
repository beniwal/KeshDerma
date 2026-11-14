import 'server-only'
import { cacheLife, cacheTag } from 'next/cache'
import { publicDb } from '@/lib/supabase/clients'
import { TAGS } from '@/lib/cache-tags'
import type { Database } from '@/lib/supabase/database.types'

export type DoctorRow = Database['public']['Tables']['doctors']['Row']
export type ServiceRow = Database['public']['Tables']['services']['Row']

/** Active doctors, ordered. Public data, cached until admin edits a doctor. */
export async function getDoctors(): Promise<DoctorRow[]> {
  'use cache'
  cacheLife('max')
  cacheTag(TAGS.doctors)
  const { data, error } = await publicDb().from('doctors').select('*').eq('active', true).order('sort')
  if (error) throw new Error(`doctors: ${error.message}`)
  return data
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
  const { data, error } = await publicDb()
    .from('services')
    .select('*')
    .eq('active', true)
    .eq('show_online', true)
    .order('sort')
  if (error) throw new Error(`services: ${error.message}`)
  return data
}
