import 'server-only'

/**
 * Typed access to server-side environment variables.
 * Integrations are optional in development: each adapter checks `integrations.*`
 * and falls back to logging when its keys are missing.
 */
function opt(name: string): string | undefined {
  const v = process.env[name]
  return v && v.trim() !== '' ? v.trim() : undefined
}

function req(name: string): string {
  const v = opt(name)
  if (!v) throw new Error(`Missing required environment variable ${name}`)
  return v
}

export const env = {
  get supabaseUrl() {
    return req('NEXT_PUBLIC_SUPABASE_URL')
  },
  get supabaseAnonKey() {
    return req('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  },
  get supabaseServiceKey() {
    return req('SUPABASE_SERVICE_ROLE_KEY')
  },
  siteUrl: (opt('NEXT_PUBLIC_SITE_URL') ?? 'http://localhost:3000').replace(/\/$/, ''),
  cronSecret: opt('CRON_SECRET'),
  tokenSecret: opt('APP_TOKEN_SECRET') ?? 'dev-only-token-secret-change-me',
  requireOwnerMfa: (opt('ADMIN_REQUIRE_OWNER_MFA') ?? 'true') !== 'false',

  razorpay: {
    keyId: opt('NEXT_PUBLIC_RAZORPAY_KEY_ID'),
    keySecret: opt('RAZORPAY_KEY_SECRET'),
    webhookSecret: opt('RAZORPAY_WEBHOOK_SECRET'),
  },
  whatsapp: {
    token: opt('WHATSAPP_TOKEN'),
    phoneNumberId: opt('WHATSAPP_PHONE_NUMBER_ID'),
    verifyToken: opt('WHATSAPP_VERIFY_TOKEN'),
    appSecret: opt('WHATSAPP_APP_SECRET'),
    templateLang: opt('WHATSAPP_TEMPLATE_LANG') ?? 'en',
  },
  email: {
    resendKey: opt('RESEND_API_KEY'),
    from: opt('EMAIL_FROM') ?? 'KeshDerma Clinic <care@keshderma.example>',
    receptionEmail: opt('RECEPTION_EMAIL'),
  },
  google: {
    placesKey: opt('GOOGLE_PLACES_API_KEY'),
    serviceAccountEmail: opt('GOOGLE_SERVICE_ACCOUNT_EMAIL'),
    serviceAccountKey: opt('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY')?.replace(/\\n/g, '\n'),
  },
  turnstile: {
    siteKey: opt('NEXT_PUBLIC_TURNSTILE_SITE_KEY'),
    secretKey: opt('TURNSTILE_SECRET_KEY'),
  },
  receptionWhatsapp: opt('RECEPTION_WHATSAPP'),
}

export const integrations = {
  get razorpay() {
    return Boolean(env.razorpay.keyId && env.razorpay.keySecret)
  },
  get whatsapp() {
    return Boolean(env.whatsapp.token && env.whatsapp.phoneNumberId)
  },
  get email() {
    return Boolean(env.email.resendKey)
  },
  get googleCalendar() {
    return Boolean(env.google.serviceAccountEmail && env.google.serviceAccountKey)
  },
  get googlePlaces() {
    return Boolean(env.google.placesKey)
  },
  get turnstile() {
    return Boolean(env.turnstile.secretKey)
  },
}
