# WhatsApp message templates

Exact texts to submit in **Meta WhatsApp Manager → Message templates**. Every template is category **Utility**, and each one is created twice: once in English and once in Hindi. Use the same template name for both languages.

- **English language code:** "English template language" in Admin → Settings → Integrations → WhatsApp. The default is `en`. If you create the English versions as "English (US)", set it to `en_US`.
- **Hindi language code:** `hi`.
- **Choosing the language:** each message uses the patient's language, taken from `appointments.locale` (or `patients.locale`). Staff alerts are always sent in English.

The variables are positional (`{{1}}`, `{{2}}` …) and must match the builders in `src/lib/notify/templates/booking.ts` (appointments) and the payments code (payment templates). Variable values never contain line breaks; the sender strips them.

## URL buttons

Meta allows a dynamic part only at the **end** of a button URL. Replace `{SITE}` with the live site URL, with no trailing slash (for example `https://keshderma.in`).

| Button | English template URL | Hindi template URL | Suffix our code sends |
|---|---|---|---|
| Manage booking | `{SITE}/en/appointment/{{1}}` | `{SITE}/hi/appointment/{{1}}` | The manage token |
| Feedback | `{SITE}/en/feedback?a={{1}}` | `{SITE}/hi/feedback?a={{1}}` | The appointment ref, e.g. `AB12CD34` |
| Pay | `https://rzp.io/{{1}}` | `https://rzp.io/{{1}}` | Everything in the Razorpay short URL after `https://rzp.io/`, e.g. `i/AbCd123` |

The **manage token** is one of two values:

- the private token created at booking, in the first confirmation; or
- a signed, expiring token, in later messages (payment confirmation, reminders, staff resends). It looks like `a~<id>.<expiry>.<signature>`.

Both work with the same URL. Each token is a bearer credential, so it must never be logged.

When Meta asks for a sample URL suffix, use `sample-token` for appointments, `AB12CD34` for feedback and `nxrHnLJ` for payments.

---

## booking_confirmed

**When it is sent:** a prepaid booking whose payment was received, a free booking, or a staff resend of either.

**Variables:**

- `{{1}}` first name
- `{{2}}` service
- `{{3}}` date and time, e.g. "Monday, 9 November, 10:00 am"
- `{{4}}` booking ref

**Button:** URL "Manage booking", suffix = the manage token.

**English**
```
Hello {{1}}, your appointment at KeshDerma Clinic is confirmed.

Service: {{2}}
Date & time: {{3}}
Booking ref: {{4}}

Please join your video consultation a few minutes early. You can reschedule or cancel online using the button below.
```
Button text: `Manage booking`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक में आपका अपॉइंटमेंट पक्का हो गया है।

सेवा: {{2}}
तारीख़ और समय: {{3}}
बुकिंग नंबर: {{4}}

कृपया अपने वीडियो परामर्श में कुछ मिनट पहले जुड़ें। नीचे दिए बटन से आप ऑनलाइन समय बदल या रद्द कर सकते हैं।
```
Button text: `बुकिंग देखें`

## booking_received

**When it is sent:** the booking is made and the fee is paid later, by a payment link the clinic sends before the consultation. This covers pay-later online bookings, phone bookings when the desk ticks "send confirmation", and online holds that the patient switched to paying later.

**Variables:** the same as `booking_confirmed`.

**Button:** URL "Manage booking", suffix = the manage token.

> The comment for `booking_received` in `src/lib/notify/whatsapp.ts` does not mention a button. Our code does send one, because pay-later patients need the reschedule and cancel link too. Create this template **with** the button.

**English**
```
Hello {{1}}, your appointment at KeshDerma Clinic is booked.

Service: {{2}}
Date & time: {{3}}
Booking ref: {{4}}

We will send you a secure payment link for the consultation fee before your appointment. Need to change the time? Use the button below.
```
Button text: `Manage booking`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक में आपका अपॉइंटमेंट बुक हो गया है।

सेवा: {{2}}
तारीख़ और समय: {{3}}
बुकिंग नंबर: {{4}}

परामर्श शुल्क के लिए हम अपॉइंटमेंट से पहले आपको सुरक्षित भुगतान लिंक भेजेंगे। समय बदलना है? नीचे दिए बटन का उपयोग करें।
```
Button text: `बुकिंग देखें`

## reminder_24h

**When it is sent:** at the larger value of `reminderHoursBefore` (24 hours by default), and only to bookings that already existed when that window opened. It is sent once per appointment.

**Variables:**

- `{{1}}` first name
- `{{2}}` date and time
- `{{3}}` for video consultations (all of them now), "Video consultation. The link will be sent on WhatsApp."

**Button:** URL "Manage booking", suffix = the manage token.

**English**
```
Hello {{1}}, a reminder of your appointment at KeshDerma Clinic on {{2}}.

Where: {{3}}

Please keep any previous prescriptions or reports ready to share. Can't make it? Reschedule or cancel with the button below.
```
Button text: `Manage booking`

**Hindi**
```
नमस्ते {{1}}, {{2}} को केशडर्मा क्लिनिक में आपके अपॉइंटमेंट का रिमाइंडर।

स्थान: {{3}}

कृपया पुराने पर्चे या रिपोर्ट दिखाने के लिए तैयार रखें। नहीं जुड़ पाएँगे? नीचे दिए बटन से समय बदलें या रद्द करें।
```
Button text: `बुकिंग देखें`

## reminder_2h

**When it is sent:** at the smaller value of `reminderHoursBefore` (2 hours by default). It is sent once per appointment.

**Variables:**

- `{{1}}` first name
- `{{2}}` time, e.g. "10:00 am"

**Button:** URL "Manage booking", suffix = the manage token.

**English**
```
Hello {{1}}, your video consultation with KeshDerma Clinic is today at {{2}}. Please join a few minutes early from a quiet, well-lit place.
```
Button text: `Manage booking`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक के साथ आपका वीडियो परामर्श आज {{2}} बजे है। कृपया कुछ मिनट पहले किसी शांत और अच्छी रोशनी वाली जगह से जुड़ें।
```
Button text: `बुकिंग देखें`

## rescheduled

**When it is sent:** after the patient, or the desk, moves an appointment. A reschedule creates a new booking, so `{{3}}` is the new ref.

**Variables:**

- `{{1}}` first name
- `{{2}}` new date and time
- `{{3}}` booking ref

**Button:** URL "Manage booking", suffix = the manage token.

**English**
```
Hello {{1}}, your appointment at KeshDerma Clinic has been moved to {{2}}.

Booking ref: {{3}}

Any payment you made has moved with your booking.
```
Button text: `Manage booking`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक में आपका अपॉइंटमेंट अब {{2}} को है।

बुकिंग नंबर: {{3}}

आपका किया गया भुगतान नई बुकिंग पर लागू हो गया है।
```
Button text: `बुकिंग देखें`

## cancelled

**When it is sent:** after a cancellation by the patient, by staff, or for clinic leave (a bulk cancel from Schedule → Holidays).

**Variables:**

- `{{1}}` first name
- `{{2}}` date and time of the cancelled visit
- `{{3}}` refund note, a full sentence in the patient's language. Our code picks one of these:
  - "A refund of ₹250 has been initiated to your original payment method (5–7 working days)."
  - "As per our cancellation policy, this booking is not eligible for a refund."
  - "No payment was taken for this booking."
  - "Our team will process any refund due and confirm it with you."

**Button:** none. If you want one, add a static URL button `{SITE}/en/book` (or `{SITE}/hi/book` in the Hindi template).

**English**
```
Hello {{1}}, your appointment at KeshDerma Clinic on {{2}} has been cancelled.

{{3}}

We hope to see you soon. You can book a new time on our website or reply here.
```

**Hindi**
```
नमस्ते {{1}}, {{2}} को केशडर्मा क्लिनिक में आपका अपॉइंटमेंट रद्द कर दिया गया है।

{{3}}

आशा है जल्द मुलाक़ात होगी। आप हमारी वेबसाइट पर नया समय बुक कर सकते हैं या यहाँ जवाब दे सकते हैं।
```

## payment_link

**Owned by:** the payments workstream.

**When it is sent:** the clinic sends a payment link, for example for a pay-later video consultation or a treatment package.

**Variables:**

- `{{1}}` first name
- `{{2}}` amount, e.g. "₹600"
- `{{3}}` purpose, e.g. "Video consultation"

**Button:** URL "Pay now". Base `https://rzp.io/{{1}}`; suffix = everything in the Razorpay short URL after `https://rzp.io/`, for example `i/AbCd123`. Keep the base this broad because Razorpay short URLs do not always use the `/i/` path.

**English**
```
Hello {{1}}, here is your secure payment link from KeshDerma Clinic.

Amount: {{2}}
For: {{3}}

Tap the button below to pay by UPI, card or netbanking.
```
Button text: `Pay now`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक की ओर से आपका सुरक्षित भुगतान लिंक।

राशि: {{2}}
किसके लिए: {{3}}

UPI, कार्ड या नेटबैंकिंग से भुगतान के लिए नीचे दिया बटन दबाएँ।
```
Button text: `अभी भुगतान करें`

## payment_received

**Owned by:** the payments workstream.

**When it is sent:** a captured payment.

**Variables:**

- `{{1}}` first name
- `{{2}}` amount
- `{{3}}` receipt or invoice number

**Button:** none.

**English**
```
Hello {{1}}, we have received your payment of {{2}}. Thank you.

Receipt no.: {{3}}

Your receipt has also been emailed to you if we have your email address.
```

**Hindi**
```
नमस्ते {{1}}, आपका {{2}} का भुगतान मिल गया है। धन्यवाद।

रसीद संख्या: {{3}}

अगर आपका ईमेल पता हमारे पास है, तो रसीद ईमेल पर भी भेज दी गई है।
```

## feedback_request

**When it is sent:** once per appointment, when staff mark it completed.

**Variables:** `{{1}}` first name.

**Button:** URL "Share feedback". Base `{SITE}/en/feedback?a={{1}}` (or `{SITE}/hi/feedback?a={{1}}`); suffix = the appointment ref.

**English**
```
Hello {{1}}, thank you for consulting KeshDerma Clinic. We hope your consultation went well.

Could you spare a minute to tell us about your experience? It helps us care for you better.
```
Button text: `Share feedback`

**Hindi**
```
नमस्ते {{1}}, केशडर्मा क्लिनिक से परामर्श के लिए धन्यवाद। आशा है आपका परामर्श अच्छा रहा।

क्या आप एक मिनट निकालकर अपना अनुभव बता सकते हैं? इससे हमें आपकी बेहतर देखभाल करने में मदद मिलती है।
```
Button text: `अपनी राय दें`

## staff_alert

**When it is sent:** to reception (the reception WhatsApp number in Admin → Settings → Integrations → WhatsApp, or the clinic's WhatsApp number if that is not set) for new online bookings, online bookings left unfinished (the patient gave their details but did not book or pay), payments, patient cancellations and reschedules, payment conflicts, and refunds that could not start.

**Variables:** `{{1}}` the alert text, one line, at most 900 characters.

**Button:** none.

**Language:** English only. Create just the English version.

```
KeshDerma front desk: {{1}}
```

Example of `{{1}}`: `New online booking AB12CD34: Asha Verma (+919876543210) · Hair & Scalp Consultation · 9 Nov 10:00 am · pay later ₹500`

---

## Webhook (delivery status)

In **Meta → WhatsApp → Configuration**:

- **Callback URL:** `{SITE}/api/whatsapp/webhook`
- **Verify token:** the one shown in Admin → Settings → Integrations → WhatsApp (save that page first)
- **Fields:** subscribe to `messages`

The app checks `X-Hub-Signature-256` using the app secret saved on the same page. It then updates `notification_log` to sent, delivered, read or failed, matched on the WhatsApp message id. A message never moves back to an earlier status. Failed messages show in **Admin → Messages log**, where the desk can retry them.
