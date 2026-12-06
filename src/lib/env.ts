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
  /**
   * Signs patient links (manage, invoice and private-file links). Read lazily so a missing secret
   * fails the request that needs it in production instead of signing with a value anyone can read
   * in this repository.
   */
  get tokenSecret(): string {
    const secret = opt('APP_TOKEN_SECRET')
    if (secret) return secret
    if (process.env.NODE_ENV === 'production') throw new Error('APP_TOKEN_SECRET is not set')
    return 'dev-only-token-secret-change-me'
  },
  requireOwnerMfa: (opt('ADMIN_REQUIRE_OWNER_MFA') ?? 'true') !== 'false',
  // Mobile apps older than these get "please update" from /api/v1 (e.g. "1.2.0"). Unset: no minimum.
  appMinVersion: {
    admin: opt('APP_MIN_VERSION_ADMIN'),
    patient: opt('APP_MIN_VERSION_PATIENT'),
  },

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
  // Fallback email settings, used until they are saved in Admin → Settings → Email.
  // DISABLE_EMAIL=1 turns email off whatever is saved (test runs).
  email: {
    disabled: ['1', 'true'].includes(opt('DISABLE_EMAIL') ?? ''),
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
  // Expo push for the mobile apps. Works without a token; with "enhanced push security" on in the
  // Expo project, sends need this access token.
  expoAccessToken: opt('EXPO_ACCESS_TOKEN'),
  // SMS sign-in codes for the patient app (MSG91, with a DLT-approved template). Without keys,
  // development prints the code in the server log and production says sign-in is unavailable.
  sms: {
    msg91AuthKey: opt('MSG91_AUTH_KEY'),
    msg91TemplateId: opt('MSG91_OTP_TEMPLATE_ID'),
    // Most codes sent in a day before sending stops (protects against SMS-pumping fraud).
    dailyCap: Number(opt('SMS_DAILY_CAP')) || 300,
  },
  // App Review sign-in: this phone accepts this fixed code and no SMS is sent. Leave empty in normal use.
  appReview: {
    phone: opt('APP_REVIEW_PHONE'),
    otp: opt('APP_REVIEW_OTP'),
  },
}

export const integrations = {
  get razorpay() {
    return Boolean(env.razorpay.keyId && env.razorpay.keySecret)
  },
  get whatsapp() {
    return Boolean(env.whatsapp.token && env.whatsapp.phoneNumberId)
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
  get sms() {
    return Boolean(env.sms.msg91AuthKey && env.sms.msg91TemplateId)
  },
}
