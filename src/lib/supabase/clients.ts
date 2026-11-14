import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import type { Database } from './database.types'
import { env } from '@/lib/env'

export type DB = Database
export type TypedClient = ReturnType<typeof createClient<Database>>

const noSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

/**
 * Anonymous client with no cookies. Safe inside `'use cache'` functions: RLS limits it to
 * published content, and it never reads request data.
 */
export function publicDb(): TypedClient {
  return createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, noSession)
}

/**
 * Service-role client. Bypasses RLS: use only on the server after validating input and,
 * for admin actions, after `requireRole()`. Never pass its results to the client unfiltered.
 */
export function serviceDb(): TypedClient {
  return createClient<Database>(env.supabaseUrl, env.supabaseServiceKey, noSession)
}

/**
 * Session client bound to the signed-in staff member's cookies. RLS applies with their role.
 * Reads cookies, so call it only in request-time code (admin pages, server actions, route handlers).
 */
export async function sessionDb() {
  // Session reads are always request-time; tell the renderer before auth code reads the clock.
  await connection()
  const cookieStore = await cookies()
  return createServerClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options)
        } catch {
          // Called from a Server Component: cookies are read-only there. The proxy refreshes sessions.
        }
      },
    },
  })
}
