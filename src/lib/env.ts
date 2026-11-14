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

/** A bare address is sent as "KeshDerma Clinic <address>". */
function mailFrom(value: string | undefined): string {
  if (!value) return ''
  return value.includes('<') ? value : `KeshDerma Clinic <${value}>`
}

export const env = {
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
    host: opt('SMTP_HOST'),
    port: Number(opt('SMTP_PORT')) || 587,
    // 465 is implicit TLS; 587 and 25 upgrade with STARTTLS.
    secure: opt('SMTP_SECURE') ? opt('SMTP_SECURE') === 'true' : Number(opt('SMTP_PORT')) === 465,
    user: opt('SMTP_USER'),
    password: process.env.SMTP_PASSWORD ?? '',
    from: mailFrom(opt('MAIL_FROM') ?? opt('SMTP_USER')),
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
    return Boolean(env.email.host && env.email.from)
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
