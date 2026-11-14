import { describe, expect, it } from 'vitest'
import {
  checkoutSignature,
  verifyCheckoutSignature,
  verifyPaymentLinkSignature,
  verifyWebhookSignature,
  webhookSignature,
} from '@/lib/razorpay/signature'

// Expected digests computed independently with: printf '%s' '<payload>' | openssl dgst -sha256 -hmac '<secret>'
const KEY_SECRET = 'EnLs21M47BllR3X8PSFtjtbd'
const CHECKOUT_SIG = '0d4e745a1838664ad6c9c9902212a32d627d68e917290b0ad5f08ff4561bc50f'

const WEBHOOK_SECRET = 'whsec_test_123'
const WEBHOOK_BODY = '{"entity":"event","event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_29QQoUBi66xm2f","amount":50000}}},"created_at":1700000000}'
const WEBHOOK_SIG = 'c9b85065392f521105b5afb98cfa734035ba99b39240494d53be86ee8c2ae833'
const UNICODE_BODY = '{"note":"नमस्ते ₹500"}'
const UNICODE_SIG = '5029349ab7518c4e76577a7c9d552c2854c041729f9558b8f92969bb44853c53'

const LINK = {
  paymentLinkId: 'plink_Ip9TvxxSEVfDbu',
  referenceId: '7f3b2a10-0d4e-4c55-9a8e-2b1f00c0ffee',
  status: 'paid',
  paymentId: 'pay_Ip9U3sBVgvEcau',
  signature: 'a3ea834a432f03da29ed769a543316532193297750b2874e784b3e38d19d2626',
}

describe('checkout signature: HMAC-SHA256("order_id|payment_id", key_secret)', () => {
  it('matches the known vector', () => {
    expect(checkoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', KEY_SECRET)).toBe(CHECKOUT_SIG)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', CHECKOUT_SIG, KEY_SECRET)).toBe(true)
  })

  it('accepts upper-case hex and surrounding whitespace from form posts', () => {
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', ` ${CHECKOUT_SIG.toUpperCase()} `, KEY_SECRET)).toBe(true)
  })

  it('rejects swapped ids, another secret, truncated or malformed signatures and missing input', () => {
    expect(verifyCheckoutSignature('pay_IH4NVgf4Dreq1l', 'order_IEIaMR65cu6nz3', CHECKOUT_SIG, KEY_SECRET)).toBe(false)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', CHECKOUT_SIG, 'other-secret')).toBe(false)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', CHECKOUT_SIG.slice(0, 63), KEY_SECRET)).toBe(false)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', `${CHECKOUT_SIG.slice(0, 63)}g`, KEY_SECRET)).toBe(false)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', null, KEY_SECRET)).toBe(false)
    expect(verifyCheckoutSignature('order_IEIaMR65cu6nz3', 'pay_IH4NVgf4Dreq1l', CHECKOUT_SIG, null)).toBe(false)
    expect(verifyCheckoutSignature('', 'pay_IH4NVgf4Dreq1l', CHECKOUT_SIG, KEY_SECRET)).toBe(false)
  })
})

describe('webhook signature: HMAC-SHA256(raw body, webhook secret)', () => {
  it('matches the known vector for a string and for the raw bytes', () => {
    expect(webhookSignature(WEBHOOK_BODY, WEBHOOK_SECRET)).toBe(WEBHOOK_SIG)
    expect(verifyWebhookSignature(WEBHOOK_BODY, WEBHOOK_SIG, WEBHOOK_SECRET)).toBe(true)
    expect(verifyWebhookSignature(Buffer.from(WEBHOOK_BODY), WEBHOOK_SIG, WEBHOOK_SECRET)).toBe(true)
  })

  it('signs the exact UTF-8 bytes (Hindi text and the rupee sign)', () => {
    expect(verifyWebhookSignature(Buffer.from(UNICODE_BODY, 'utf8'), UNICODE_SIG, WEBHOOK_SECRET)).toBe(true)
  })

  it('rejects any change to the body, a missing header or a missing secret', () => {
    expect(verifyWebhookSignature(WEBHOOK_BODY.replace('50000', '50001'), WEBHOOK_SIG, WEBHOOK_SECRET)).toBe(false)
    expect(verifyWebhookSignature(`${WEBHOOK_BODY} `, WEBHOOK_SIG, WEBHOOK_SECRET)).toBe(false)
    expect(verifyWebhookSignature(WEBHOOK_BODY, null, WEBHOOK_SECRET)).toBe(false)
    expect(verifyWebhookSignature(WEBHOOK_BODY, WEBHOOK_SIG, null)).toBe(false)
    expect(verifyWebhookSignature(WEBHOOK_BODY, WEBHOOK_SIG, '')).toBe(false)
  })
})

describe('payment link callback signature', () => {
  it('matches the known vector for "plink|reference|status|payment"', () => {
    expect(verifyPaymentLinkSignature(LINK, KEY_SECRET)).toBe(true)
  })

  it('rejects a tampered status, reference or payment id', () => {
    expect(verifyPaymentLinkSignature({ ...LINK, status: 'cancelled' }, KEY_SECRET)).toBe(false)
    expect(verifyPaymentLinkSignature({ ...LINK, referenceId: 'other' }, KEY_SECRET)).toBe(false)
    expect(verifyPaymentLinkSignature({ ...LINK, paymentId: 'pay_other' }, KEY_SECRET)).toBe(false)
    expect(verifyPaymentLinkSignature({ ...LINK, signature: undefined }, KEY_SECRET)).toBe(false)
  })
})
