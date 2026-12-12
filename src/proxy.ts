import { NextResponse, type NextRequest } from 'next/server'
import { jwtVerify } from 'jose'
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from '@/i18n/config'

/**
 * 1. Public pages: redirect un-prefixed paths ("/", "/blog") to the visitor's language
 *    (saved cookie, else Accept-Language, else English).
 * 2. Admin: send visitors without a valid session cookie to the login page.
 *    This is only an optimistic check; every admin page and action re-verifies with requireRole().
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return adminSession(request)
  }

  const first = pathname.split('/')[1]
  if (isLocale(first)) return NextResponse.next()

  // The target depends on the visitor's language, so the redirect is temporary (307) and varies by
  // the headers it was chosen from: a cache must not send a Hindi reader's redirect to everyone.
  // Search engines index /en and /hi directly (hreflang, x-default → /en), never the bare path.
  const url = request.nextUrl.clone()
  url.pathname = `/${preferredLocale(request)}${pathname === '/' ? '' : pathname}`
  const response = NextResponse.redirect(url, 307)
  response.headers.set('Vary', 'Accept-Language, Cookie')
  response.headers.set('Cache-Control', 'private, no-cache')
  return response
}

function preferredLocale(request: NextRequest): Locale {
  const saved = request.cookies.get(LOCALE_COOKIE)?.value
  if (isLocale(saved)) return saved
  const accept = request.headers.get('accept-language') ?? ''
  // Pick Hindi only when the browser prefers it over English.
  const ranked = accept
    .split(',')
    .map((part) => {
      const [tag, q] = part.trim().split(';q=')
      return { lang: tag.toLowerCase().split('-')[0], q: q ? Number(q) : 1 }
    })
    .sort((a, b) => b.q - a.q)
  for (const { lang } of ranked) {
    if (lang === 'hi') return 'hi'
    if (lang === 'en') return 'en'
  }
  return defaultLocale
}

const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/set-password', '/admin/forgot-password']
// Same cookie and key as src/lib/auth/session.ts (which is server-only, so not imported here).
const SESSION_COOKIE = 'kd_session'

async function signedIn(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token) return false
  const secret = process.env.SESSION_SECRET ?? (process.env.NODE_ENV === 'production' ? '' : 'dev-only-insecure-session-secret-change-me')
  if (!secret) return false
  try {
    await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] })
    return true
  } catch {
    return false
  }
}

async function adminSession(request: NextRequest) {
  const isPublic = PUBLIC_ADMIN_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))
  if (!isPublic && !(await signedIn(request))) {
    const url = request.nextUrl.clone()
    url.pathname = '/admin/login'
    url.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(url)
  }
  const response = NextResponse.next({ request })
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return response
}

export const config = {
  matcher: [
    // Everything except Next internals, API routes, metadata files and static assets.
    '/((?!_next/|api/|uploads/|brand/|media/|favicon\\.ico|icon\\.png|apple-icon\\.png|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|txt|xml|js|css|woff2?)$).*)',
  ],
}
