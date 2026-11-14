-- Feedback seed: SAMPLE testimonials only (is_sample = true), so the sliders and the testimonials page
-- can be reviewed before real patients share feedback. The site marks every one with "Sample content".
--
-- Deliberately NOT seeded:
--   * Google review snapshots: reviews are shown only from real Places API responses.
--   * Before/after cases: images are published only with a patient's written consent.
--
-- Idempotent: fixed ids, `on conflict do nothing`. Remove the samples before launch with:
--   delete from public.testimonials where is_sample;

insert into public.testimonials
  (id, patient_name, display_name, city, rating, body, locale, brand, source, publish_consent, status, featured, is_sample, approved_at)
values
  ('5a3e0000-0000-4000-8000-000000000001', 'Sample patient (seed)', 'Rahul M.', 'Jaipur', 5,
   'I liked that the advice covered sleep, diet and routine, not just products. Everything was explained patiently and I always knew what the next step was.',
   'en', 'kesh', 'admin', true, 'approved', true, true, now()),

  ('5a3e0000-0000-4000-8000-000000000002', 'Sample patient (seed)', 'Neha S.', 'Delhi', 5,
   'Booking online was simple and I was seen on time. The doctor explained what to expect over the coming weeks and was honest that every skin responds differently.',
   'en', 'derma', 'admin', true, 'approved', true, true, now()),

  ('5a3e0000-0000-4000-8000-000000000003', 'Sample patient (seed)', 'सुनीता व.', 'जयपुर', 5,
   'डॉक्टर ने मेरी दिनचर्या और खान-पान के बारे में विस्तार से पूछा और हर बात आसान भाषा में समझाई। स्टाफ़ का व्यवहार भी बहुत अच्छा था।',
   'hi', 'kesh', 'admin', true, 'approved', false, true, now()),

  ('5a3e0000-0000-4000-8000-000000000004', 'Sample patient (seed)', 'Arjun P.', 'Ajmer', 4,
   'A calm, clean clinic and a friendly front desk. The consultation felt unhurried, and the reminders on WhatsApp before my follow-up were helpful.',
   'en', 'both', 'admin', true, 'approved', false, true, now()),

  ('5a3e0000-0000-4000-8000-000000000005', 'Sample patient (seed)', 'अमित श.', 'उदयपुर', 4,
   'वीडियो परामर्श आसान रहा। डॉक्टर ने धैर्य से मेरी बात सुनी और आगे क्या करना है, यह साफ़ बताया।',
   'hi', 'derma', 'admin', true, 'approved', false, true, now()),

  ('5a3e0000-0000-4000-8000-000000000006', 'Sample patient (seed)', 'Kavya R.', 'Jodhpur', 5,
   'The doctor listened first and asked about stress and sleep as well as my scalp. I came away with a simple routine I could actually keep up with at home.',
   'en', 'kesh', 'admin', true, 'approved', false, true, now())
on conflict (id) do nothing;
