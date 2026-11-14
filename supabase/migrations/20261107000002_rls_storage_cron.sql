-- Row level security. Mirrors the admin permission matrix:
--   owner: everything · doctor: own schedule/patients, content, results · reception: front desk, payments
--   editor: content and feedback only. Public (anon) reads only published content.
-- Server code that must bypass RLS (bookings, webhooks, audit writes) uses the service role key.

alter table public.doctors enable row level security;
alter table public.staff enable row level security;
alter table public.services enable row level security;
alter table public.availability_rules enable row level security;
alter table public.time_off enable row level security;
alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.refunds enable row level security;
alter table public.document_counters enable row level security;
alter table public.invoices enable row level security;
alter table public.content_pages enable row level security;
alter table public.blog_categories enable row level security;
alter table public.blog_posts enable row level security;
alter table public.blog_post_categories enable row level security;
alter table public.media enable row level security;
alter table public.testimonials enable row level security;
alter table public.google_review_snapshots enable row level security;
alter table public.results_cases enable row level security;
alter table public.enquiries enable row level security;
alter table public.notification_log enable row level security;
alter table public.settings enable row level security;
alter table public.audit_log enable row level security;
alter table public.rate_limits enable row level security;

-- Doctors -------------------------------------------------------------------
create policy doctors_public_read on public.doctors for select using (active or public.is_staff());
create policy doctors_owner_write on public.doctors for all
  using (public.has_role('{owner}')) with check (public.has_role('{owner}'));
create policy doctors_self_update on public.doctors for update
  using (public.has_role('{doctor}') and id = public.staff_doctor_id())
  with check (public.has_role('{doctor}') and id = public.staff_doctor_id());

-- Staff ---------------------------------------------------------------------
create policy staff_self_read on public.staff for select using (user_id = auth.uid() or public.has_role('{owner}'));
create policy staff_owner_write on public.staff for all
  using (public.has_role('{owner}')) with check (public.has_role('{owner}'));

-- Services ------------------------------------------------------------------
create policy services_public_read on public.services for select using ((active and show_online) or public.is_staff());
create policy services_owner_write on public.services for all
  using (public.has_role('{owner}')) with check (public.has_role('{owner}'));

-- Availability and time off -------------------------------------------------
create policy availability_staff_read on public.availability_rules for select using (public.is_staff());
create policy availability_write on public.availability_rules for all
  using (public.has_role('{owner}') or (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id()))
  with check (public.has_role('{owner}') or (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id()));

create policy time_off_staff_read on public.time_off for select using (public.is_staff());
create policy time_off_write on public.time_off for all
  using (public.has_role('{owner}') or (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id()))
  with check (public.has_role('{owner}') or (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id()));

-- Patients ------------------------------------------------------------------
create policy patients_front_desk on public.patients for all
  using (public.has_role('{owner,reception}')) with check (public.has_role('{owner,reception}'));
create policy patients_doctor_read on public.patients for select using (
  public.has_role('{doctor}') and exists (
    select 1 from public.appointments a where a.patient_id = patients.id and a.doctor_id = public.staff_doctor_id()
  )
);

-- Appointments --------------------------------------------------------------
create policy appointments_front_desk on public.appointments for all
  using (public.has_role('{owner,reception}')) with check (public.has_role('{owner,reception}'));
create policy appointments_doctor_read on public.appointments for select
  using (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id());
create policy appointments_doctor_update on public.appointments for update
  using (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id())
  with check (public.has_role('{doctor}') and doctor_id = public.staff_doctor_id());

-- Payments, refunds, invoices -----------------------------------------------
create policy payments_front_desk on public.payments for all
  using (public.has_role('{owner,reception}')) with check (public.has_role('{owner,reception}'));
create policy payments_doctor_read on public.payments for select using (
  public.has_role('{doctor}') and exists (
    select 1 from public.appointments a where a.id = payments.appointment_id and a.doctor_id = public.staff_doctor_id()
  )
);
create policy payment_events_owner_read on public.payment_events for select using (public.has_role('{owner}'));
create policy refunds_read on public.refunds for select using (public.has_role('{owner,reception}'));
create policy refunds_owner_write on public.refunds for insert with check (public.has_role('{owner}'));
create policy invoices_read on public.invoices for select using (public.has_role('{owner,reception,doctor}'));

-- Content -------------------------------------------------------------------
create policy content_pages_public_read on public.content_pages for select
  using (status = 'published' or public.is_staff());
create policy content_pages_write on public.content_pages for all
  using (public.has_role('{owner,doctor,editor}')) with check (public.has_role('{owner,doctor,editor}'));

create policy blog_categories_public_read on public.blog_categories for select using (true);
create policy blog_categories_write on public.blog_categories for all
  using (public.has_role('{owner,doctor,editor}')) with check (public.has_role('{owner,doctor,editor}'));

create policy blog_posts_public_read on public.blog_posts for select
  using (status = 'published' or public.is_staff());
create policy blog_posts_write on public.blog_posts for all
  using (public.has_role('{owner,doctor,editor}')) with check (public.has_role('{owner,doctor,editor}'));

create policy blog_post_categories_public_read on public.blog_post_categories for select using (
  public.is_staff() or exists (select 1 from public.blog_posts p where p.id = post_id and p.status = 'published')
);
create policy blog_post_categories_write on public.blog_post_categories for all
  using (public.has_role('{owner,doctor,editor}')) with check (public.has_role('{owner,doctor,editor}'));

create policy media_public_read on public.media for select using (true);
create policy media_write on public.media for all
  using (public.has_role('{owner,doctor,editor}')) with check (public.has_role('{owner,doctor,editor}'));

-- Feedback ------------------------------------------------------------------
create policy testimonials_public_read on public.testimonials for select
  using (status = 'approved' or public.is_staff());
create policy testimonials_staff_write on public.testimonials for all
  using (public.is_staff()) with check (public.is_staff());

create policy reviews_public_read on public.google_review_snapshots for select using (true);

create policy results_public_read on public.results_cases for select
  using (published or public.has_role('{owner,doctor}'));
create policy results_write on public.results_cases for all
  using (public.has_role('{owner,doctor}')) with check (public.has_role('{owner,doctor}'));

-- Front desk ----------------------------------------------------------------
create policy enquiries_front_desk on public.enquiries for all
  using (public.has_role('{owner,reception}')) with check (public.has_role('{owner,reception}'));
create policy enquiries_doctor_read on public.enquiries for select using (public.has_role('{doctor}'));

create policy notifications_read on public.notification_log for select using (public.has_role('{owner,reception,doctor}'));
create policy notifications_update on public.notification_log for update
  using (public.has_role('{owner,reception}')) with check (public.has_role('{owner,reception}'));

-- Settings and audit --------------------------------------------------------
create policy settings_public_read on public.settings for select
  using (key in ('clinic', 'booking', 'site') or public.is_staff());
create policy settings_owner_write on public.settings for all
  using (public.has_role('{owner}')) with check (public.has_role('{owner}'));

create policy audit_owner_read on public.audit_log for select using (public.has_role('{owner}'));

-- document_counters, payment_events (write), rate_limits: service role only (no policies).

-- ---------------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media', 'public-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml']),
  ('private-docs', 'private-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "public media read" on storage.objects for select using (bucket_id = 'public-media');
create policy "public media staff write" on storage.objects for insert
  with check (bucket_id = 'public-media' and public.has_role('{owner,doctor,editor}'));
create policy "public media staff update" on storage.objects for update
  using (bucket_id = 'public-media' and public.has_role('{owner,doctor,editor}'));
create policy "public media staff delete" on storage.objects for delete
  using (bucket_id = 'public-media' and public.has_role('{owner,doctor,editor}'));

create policy "private docs clinical read" on storage.objects for select
  using (bucket_id = 'private-docs' and public.has_role('{owner,doctor}'));
create policy "private docs clinical write" on storage.objects for insert
  with check (bucket_id = 'private-docs' and public.has_role('{owner,doctor}'));
create policy "private docs clinical delete" on storage.objects for delete
  using (bucket_id = 'private-docs' and public.has_role('{owner,doctor}'));

-- ---------------------------------------------------------------------------
-- Scheduled jobs (pg_cron + pg_net). The app URL and secret live in app_private.config
-- and are set per environment (see README). Jobs are no-ops until configured.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create table app_private.config (
  key text primary key,
  value text not null
);

create or replace function app_private.call_app(p_path text) returns void
language plpgsql security definer set search_path = public, app_private as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from app_private.config where key = 'app_base_url';
  select value into v_secret from app_private.config where key = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url || p_path,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 15000
  );
end $$;

select cron.schedule('kd-expire-holds', '* * * * *', $$select public.expire_stale_holds()$$);
select cron.schedule('kd-reminders', '*/10 * * * *', $$select app_private.call_app('/api/cron/reminders')$$);
select cron.schedule('kd-publish-scheduled', '*/15 * * * *', $$select app_private.call_app('/api/cron/publish-scheduled')$$);
select cron.schedule('kd-reviews', '15 */6 * * *', $$select app_private.call_app('/api/cron/reviews')$$);
