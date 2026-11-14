import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from '@/i18n/config'

/**
 * 1. Public pages: redirect un-prefixed paths ("/", "/blog") to the visitor's language
 *    (saved cookie, else Accept-Language, else English).
 * 2. Admin: refresh the Supabase session cookie and send signed-out visitors to the login page.
 *    This is only an optimistic check; every admin page and action re-verifies with requireRole().
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return adminSession(request)
  }

  const first = pathname.split('/')[1]
  if (isLocale(first)) return NextResponse.next()

  const url = request.nextUrl.clone()
  url.pathname = `/${preferredLocale(request)}${pathname === '/' ? '' : pathname}`
  return NextResponse.redirect(url, 308)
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

const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/auth', '/admin/set-password', '/admin/forgot-password']

async function adminSession(request: NextRequest) {
  let response = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
          response = NextResponse.next({ request })
          for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        },
      },
    },
  )
  // Refreshes the access token if needed. Do not run code between client creation and this call.
  const { data } = await supabase.auth.getClaims()
  const signedIn = Boolean(data?.claims)
  const isPublic = PUBLIC_ADMIN_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/admin/login'
    url.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(url)
  }
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return response
}

export const config = {
  matcher: [
    // Everything except Next internals, API routes, metadata files and static assets.
    '/((?!_next/|api/|brand/|media/|favicon\\.ico|icon\\.png|apple-icon\\.png|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|.*\\.(?:png|jpg|jpeg|gif|webp|avif|svg|ico|txt|xml|js|css|woff2?)$).*)',
  ],
}
