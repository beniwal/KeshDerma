-- Core seed: settings, doctor, services, weekly hours, local staff logins.
-- Idempotent: safe to run repeatedly (psql -f) as well as via `supabase db reset`.
-- All clinic facts below are PLACEHOLDERS (marked TODO) to be replaced in Admin → Settings.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
insert into public.settings (key, value) values
('clinic', '{
  "name": "KeshDerma Clinic",
  "legalName": "KeshDerma Clinic",
  "tagline": {"en": "Complete Hair & Skin Care with Ayurveda", "hi": "केश और त्वचा की सम्पूर्ण आयुर्वेदिक देखभाल"},
  "doctorName": {"en": "Dr. Devendra", "hi": "डॉ. देवेंद्र"},
  "phone": "+919000000000",
  "whatsapp": "+919000000000",
  "email": "care@keshderma.example",
  "address": {"line1": "Clinic address line 1", "line2": "", "city": "Your City", "state": "Rajasthan", "stateCode": "08", "pincode": "000000", "country": "IN"},
  "geo": {"lat": 26.9124, "lng": 75.7873},
  "mapUrl": "https://maps.google.com/?q=KeshDerma+Clinic",
  "googlePlaceId": "",
  "googleReviewUrl": "",
  "gstin": "",
  "hours": [
    {"days": {"en": "Monday – Saturday", "hi": "सोमवार – शनिवार"}, "open": "10:00", "close": "13:30"},
    {"days": {"en": "Monday – Saturday", "hi": "सोमवार – शनिवार"}, "open": "17:00", "close": "20:00"},
    {"days": {"en": "Sunday", "hi": "रविवार"}, "open": null, "close": null}
  ],
  "social": {"instagram": "", "facebook": "", "youtube": ""},
  "stats": {"years": 12, "patients": 8000, "treatments": 25}
}'::jsonb),
('booking', '{
  "holdMinutes": 10,
  "cancelCutoffHours": 4,
  "rescheduleCutoffHours": 4,
  "fullRefundBeforeHours": 24,
  "lateCancelRefundPercent": 50,
  "reminderHoursBefore": [24, 2]
}'::jsonb),
('site', '{
  "whatsappMessage": {"en": "Hello KeshDerma Clinic, I would like to know more about a consultation.", "hi": "नमस्ते केशडर्मा क्लिनिक, मैं परामर्श के बारे में जानकारी चाहता/चाहती हूँ।"},
  "announcement": null,
  "analytics": {"provider": "none", "id": ""}
}'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Doctor (placeholder profile)
-- ---------------------------------------------------------------------------
insert into public.doctors (id, slug, name, title, bio, qualifications, registration_no, years_experience, languages, buffer_min, lead_time_min, horizon_days, sort)
values (
  '11111111-1111-4111-8111-111111111111',
  'dr-devendra',
  '{"en": "Dr. Devendra", "hi": "डॉ. देवेंद्र"}',
  '{"en": "Ayurvedic Hair & Skin Specialist", "hi": "आयुर्वेदिक बाल एवं त्वचा विशेषज्ञ"}',
  '{"en": "Dr. Devendra combines classical Ayurveda with careful modern diagnosis to treat hair fall, scalp conditions and chronic skin concerns. Every plan starts with understanding your Prakriti (constitution), lifestyle and history, and is reviewed at each follow-up.", "hi": "डॉ. देवेंद्र शास्त्रीय आयुर्वेद और सावधानीपूर्ण आधुनिक जाँच को साथ लेकर बाल झड़ना, स्कैल्प की समस्याएँ और पुरानी त्वचा समस्याओं का उपचार करते हैं। हर उपचार योजना आपकी प्रकृति, जीवनशैली और इतिहास को समझकर बनती है और हर फ़ॉलो-अप पर उसकी समीक्षा होती है।"}',
  '{BAMS,"MD (Ayurveda)"}',
  'TODO-REGISTRATION-NO',
  12,
  '{English,Hindi}',
  5, 120, 30, 0
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Services (fees are placeholders, in paise)
-- ---------------------------------------------------------------------------
insert into public.services (id, slug, name, description, duration_min, fee_paise, modes, payment_options, brand, sort) values
('22222222-0000-4000-8000-000000000001', 'hair-consultation',
 '{"en": "Hair & Scalp Consultation", "hi": "बाल व स्कैल्प परामर्श"}',
 '{"en": "Detailed history, scalp examination and a personalised Ayurvedic plan for hair fall, dandruff, thinning or greying.", "hi": "बाल झड़ना, रूसी, पतले होते या सफ़ेद होते बालों के लिए विस्तृत इतिहास, स्कैल्प जाँच और व्यक्तिगत आयुर्वेदिक योजना।"}',
 20, 50000, '{in_clinic,video}', 'both', 'kesh', 1),
('22222222-0000-4000-8000-000000000002', 'skin-consultation',
 '{"en": "Skin Consultation", "hi": "त्वचा परामर्श"}',
 '{"en": "Assessment of acne, pigmentation, eczema, psoriasis and other skin concerns, with diet and lifestyle guidance.", "hi": "मुहाँसे, पिगमेंटेशन, एक्ज़िमा, सोरायसिस और अन्य त्वचा समस्याओं का आकलन, साथ में आहार व जीवनशैली मार्गदर्शन।"}',
 20, 50000, '{in_clinic,video}', 'both', 'derma', 2),
('22222222-0000-4000-8000-000000000003', 'hair-analysis',
 '{"en": "Hair Analysis (Trichoscopy + Prakriti)", "hi": "बालों का विश्लेषण (ट्राइकोस्कोपी + प्रकृति)"}',
 '{"en": "Magnified scalp and hair-root examination with a Prakriti assessment, to find the root cause before treatment begins.", "hi": "उपचार शुरू करने से पहले मूल कारण जानने के लिए स्कैल्प व बालों की जड़ों की आवर्धित जाँच और प्रकृति आकलन।"}',
 40, 120000, '{in_clinic}', 'both', 'kesh', 3),
('22222222-0000-4000-8000-000000000004', 'prakriti-analysis',
 '{"en": "Prakriti Analysis", "hi": "प्रकृति परीक्षण"}',
 '{"en": "Understand your Ayurvedic constitution (Vata, Pitta, Kapha) and what it means for your hair, skin and diet.", "hi": "अपनी आयुर्वेदिक प्रकृति (वात, पित्त, कफ) को समझें और जानें कि आपके बालों, त्वचा और आहार के लिए इसका क्या अर्थ है।"}',
 30, 80000, '{in_clinic}', 'both', 'both', 4),
('22222222-0000-4000-8000-000000000005', 'video-consultation',
 '{"en": "Video Consultation", "hi": "वीडियो परामर्श"}',
 '{"en": "Consult the doctor from home. Prepaid; a video link is shared on WhatsApp before your slot.", "hi": "घर बैठे डॉक्टर से परामर्श लें। पूर्व भुगतान आवश्यक; आपके समय से पहले व्हाट्सऐप पर वीडियो लिंक भेजा जाएगा।"}',
 20, 60000, '{video}', 'online', 'both', 5),
('22222222-0000-4000-8000-000000000006', 'follow-up',
 '{"en": "Follow-up Visit", "hi": "फ़ॉलो-अप विज़िट"}',
 '{"en": "Progress review and plan adjustment for existing patients.", "hi": "मौजूदा मरीज़ों के लिए प्रगति की समीक्षा और योजना में बदलाव।"}',
 15, 30000, '{in_clinic,video}', 'at_clinic', 'both', 6)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Weekly hours: Monday–Saturday, two sessions (the gap is the lunch break)
-- ---------------------------------------------------------------------------
insert into public.availability_rules (id, doctor_id, weekday, start_time, end_time, slot_minutes)
select gen_random_uuid(), '11111111-1111-4111-8111-111111111111', d, s.start_t, s.end_t, 20
from generate_series(1, 6) as d
cross join (values ('10:00'::time, '13:30'::time), ('17:00'::time, '20:00'::time)) as s(start_t, end_t)
where not exists (select 1 from public.availability_rules where doctor_id = '11111111-1111-4111-8111-111111111111');

-- ---------------------------------------------------------------------------
-- Local staff logins (development only). Password for all: KeshDerma!2026
-- The owner is asked to enrol two-factor on first sign-in.
-- ---------------------------------------------------------------------------
do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'owner@keshderma.local', 'Clinic Owner', 'owner'::public.staff_role, null::uuid),
      ('aaaaaaaa-0000-4000-8000-000000000002'::uuid, 'doctor@keshderma.local', 'Dr. Devendra', 'doctor'::public.staff_role, '11111111-1111-4111-8111-111111111111'::uuid),
      ('aaaaaaaa-0000-4000-8000-000000000003'::uuid, 'reception@keshderma.local', 'Front Desk', 'reception'::public.staff_role, null::uuid),
      ('aaaaaaaa-0000-4000-8000-000000000004'::uuid, 'editor@keshderma.local', 'Content Editor', 'editor'::public.staff_role, null::uuid)
    ) as t(id, email, full_name, role, doctor_id)
  loop
    if not exists (select 1 from auth.users where id = u.id) then
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, email_change, email_change_token_new, recovery_token
      ) values (
        '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
        extensions.crypt('KeshDerma!2026', extensions.gen_salt('bf')), now(),
        '{"provider": "email", "providers": ["email"]}', jsonb_build_object('full_name', u.full_name), now(), now(),
        '', '', '', ''
      );
      insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now());
    end if;
    insert into public.staff (user_id, full_name, email, role, doctor_id)
    values (u.id, u.full_name, u.email, u.role, u.doctor_id)
    on conflict (user_id) do nothing;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Local job scheduler target (the Next.js dev server as seen from Docker).
-- Production: set these to the live site URL and its CRON_SECRET (see README).
-- ---------------------------------------------------------------------------
insert into app_private.config (key, value) values
  ('app_base_url', 'http://host.docker.internal:3100'),
  ('cron_secret', 'local-dev-cron-secret')
on conflict (key) do nothing;
