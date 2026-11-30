/**
 * Where to send a staff member after signing in: only a path inside the admin panel. Anything else
 * (another site, "//host", "/\host", which browsers read as another site) goes to /admin, so a
 * link to the real login page can never forward someone to a look-alike that asks for the password.
 */
export function safeNext(next: unknown): string {
  if (typeof next !== 'string') return '/admin'
  if (next !== '/admin' && !/^\/admin[/?#]/.test(next)) return '/admin'
  if (/[\\\u0000-\u001f]/.test(next)) return '/admin'
  return next
}
