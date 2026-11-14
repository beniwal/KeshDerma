import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { sessionDb } from '@/lib/supabase/clients'

/**
 * Landing point for Supabase email links (staff invites and password resets).
 * Supports both PKCE (?code=) and token-hash (?token_hash=&type=) links.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl
  const next = url.searchParams.get('next') ?? '/admin/set-password'
  const safeNext = next.startsWith('/admin') && !next.startsWith('//') ? next : '/admin'
  const db = await sessionDb()

  const code = url.searchParams.get('code')
  const tokenHash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null

  let ok = false
  if (code) {
    const { error } = await db.auth.exchangeCodeForSession(code)
    ok = !error
  } else if (tokenHash && type) {
    const { error } = await db.auth.verifyOtp({ token_hash: tokenHash, type })
    ok = !error
  }

  const target = new URL(ok ? safeNext : '/admin/login?error=link', url.origin)
  return NextResponse.redirect(target)
}
