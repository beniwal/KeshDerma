-- KeshDerma Clinic: core schema
-- All times are stored as timestamptz. The clinic operates in Asia/Kolkata (UTC+05:30, no DST).

create extension if not exists btree_gist;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('owner', 'doctor', 'reception', 'editor');
create type public.brand_line as enum ('kesh', 'derma', 'both');
create type public.consult_mode as enum ('in_clinic', 'video');
create type public.appointment_status as enum ('held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired');
create type public.appointment_source as enum ('online', 'walk_in', 'phone', 'admin');
create type public.payment_mode as enum ('online', 'at_clinic');
create type public.payment_status as enum ('created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded', 'cancelled');
create type public.page_type as enum ('condition', 'treatment', 'service');
create type public.content_status as enum ('draft', 'scheduled', 'published', 'archived');
create type public.enquiry_status as enum ('new', 'contacted', 'booked', 'closed');
create type public.notification_channel as enum ('whatsapp', 'email');
create type public.notification_status as enum ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Doctors and staff
-- ---------------------------------------------------------------------------
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name jsonb not null,                       -- {"en": "...", "hi": "..."}
  title jsonb,                               -- e.g. {"en": "BAMS, MD (Ayurveda)"}
  bio jsonb,
  qualifications text[] not null default '{}',
  registration_no text,
  photo_url text,
  years_experience int,
  languages text[] not null default '{English,Hindi}',
  google_calendar_id text,
  buffer_min int not null default 5 check (buffer_min >= 0),
  lead_time_min int not null default 120 check (lead_time_min >= 0),
  horizon_days int not null default 30 check (horizon_days between 1 and 180),
  daily_cap int check (daily_cap is null or daily_cap > 0),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger doctors_updated before update on public.doctors for each row execute function public.set_updated_at();

create table public.staff (
  user_id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  email text not null,
  role public.staff_role not null,
  doctor_id uuid references public.doctors on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger staff_updated before update on public.staff for each row execute function public.set_updated_at();

-- Role helpers used by RLS policies. SECURITY DEFINER so they can read staff without recursion.
create or replace function public.staff_role() returns public.staff_role
language sql stable security definer set search_path = public as $$
  select role from public.staff where user_id = auth.uid() and active
$$;

create or replace function public.has_role(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = any(roles) from public.staff where user_id = auth.uid() and active), false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.staff where user_id = auth.uid() and active)
$$;

create or replace function public.staff_doctor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select doctor_id from public.staff where user_id = auth.uid() and active
$$;

-- ---------------------------------------------------------------------------
-- Services and availability
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name jsonb not null,
  description jsonb,
  duration_min int not null default 20 check (duration_min between 5 and 240),
  fee_paise int not null default 0 check (fee_paise >= 0),
  modes public.consult_mode[] not null default '{in_clinic}',
  payment_options text not null default 'both' check (payment_options in ('online', 'at_clinic', 'both')),
  sac_code text not null default '999312',
  gst_rate numeric(5,2) not null default 0 check (gst_rate >= 0 and gst_rate <= 28),
  brand public.brand_line not null default 'both',
  show_online boolean not null default true,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger services_updated before update on public.services for each row execute function public.set_updated_at();

-- Weekly sessions. Several rows per weekday model breaks (e.g. 10:00-13:30 and 17:00-20:00).
create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),   -- 0 = Sunday (matches JS getDay)
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 20 check (slot_minutes between 5 and 240),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index availability_rules_doctor_idx on public.availability_rules (doctor_id, weekday);

-- Holidays and leave. doctor_id null = whole clinic closed.
create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid references public.doctors on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_off_range_idx on public.time_off using gist (tstzrange(starts_at, ends_at, '[)'));

-- ---------------------------------------------------------------------------
-- Patients and appointments
-- ---------------------------------------------------------------------------
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  name text not null,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger patients_updated before update on public.patients for each row execute function public.set_updated_at();

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  doctor_id uuid not null references public.doctors,
  service_id uuid not null references public.services,
  patient_id uuid not null references public.patients,
  mode public.consult_mode not null default 'in_clinic',
  start_at timestamptz not null,
  end_at timestamptz not null,
  block_end timestamptz not null,            -- end_at + buffer; used by the overlap constraint
  status public.appointment_status not null default 'held',
  hold_expires_at timestamptz,
  source public.appointment_source not null default 'online',
  payment_mode public.payment_mode not null default 'at_clinic',
  fee_paise int not null default 0,
  concern text,
  internal_notes text,
  manage_token_hash text unique,
  google_event_id text,
  reminder_24h_sent_at timestamptz,
  reminder_2h_sent_at timestamptz,
  feedback_requested_at timestamptz,
  rescheduled_from uuid references public.appointments on delete set null,
  arrived_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('patient', 'staff', 'system')),
  cancel_reason text,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (block_end >= end_at),
  -- The core guarantee: no two live bookings for one doctor can overlap (including buffer).
  constraint appointments_no_overlap exclude using gist (
    doctor_id with =,
    tstzrange(start_at, block_end, '[)') with &&
  ) where (status in ('held', 'confirmed'))
);
create index appointments_start_idx on public.appointments (start_at);
create index appointments_patient_idx on public.appointments (patient_id);
create index appointments_status_idx on public.appointments (status, hold_expires_at);
create trigger appointments_updated before update on public.appointments for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Payments, refunds, invoices
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references public.appointments on delete set null,
  patient_id uuid references public.patients on delete set null,
  purpose text not null default 'Consultation',
  amount_paise int not null check (amount_paise > 0),
  currency text not null default 'INR',
  status public.payment_status not null default 'created',
  method text,
  provider text not null default 'razorpay' check (provider in ('razorpay', 'cash', 'manual')),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_payment_link_id text unique,
  payment_link_url text,
  refunded_paise int not null default 0 check (refunded_paise >= 0),
  failure_reason text,
  attempts int not null default 0,
  paid_at timestamptz,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_appointment_idx on public.payments (appointment_id);
create index payments_created_idx on public.payments (created_at desc);
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();

-- Raw Razorpay webhook events, keyed by x-razorpay-event-id so each event is applied once.
create table public.payment_events (
  id text primary key,
  event text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete cascade,
  amount_paise int not null check (amount_paise > 0),
  razorpay_refund_id text unique,
  status text not null default 'pending',
  reason text,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

create table public.document_counters (
  series text not null,
  fy text not null,
  last_no int not null default 0,
  primary key (series, fy)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  series text not null,
  fy text not null,
  seq int not null,
  kind text not null default 'invoice' check (kind in ('invoice', 'credit_note')),
  original_invoice_id uuid references public.invoices on delete set null,
  payment_id uuid references public.payments on delete set null,
  refund_id uuid references public.refunds on delete set null,
  appointment_id uuid references public.appointments on delete set null,
  patient_id uuid references public.patients on delete set null,
  seller jsonb not null,
  bill_to jsonb not null,
  place_of_supply text,
  line_items jsonb not null,
  subtotal_paise int not null,
  cgst_paise int not null default 0,
  sgst_paise int not null default 0,
  igst_paise int not null default 0,
  total_paise int not null,
  pdf_path text,
  issued_at timestamptz not null default now(),
  unique (series, fy, seq)
);
create index invoices_payment_idx on public.invoices (payment_id);

-- Atomic per-series, per-financial-year counter.
create or replace function public.next_document_number(p_series text, p_fy text) returns int
language sql volatile security definer set search_path = public as $$
  insert into public.document_counters (series, fy, last_no) values (p_series, p_fy, 1)
  on conflict (series, fy) do update set last_no = public.document_counters.last_no + 1
  returning last_no
$$;

-- ---------------------------------------------------------------------------
-- Content: pages, blog, media
-- ---------------------------------------------------------------------------
create table public.content_pages (
  id uuid primary key default gen_random_uuid(),
  type public.page_type not null,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  locale text not null check (locale in ('en', 'hi')),
  translation_group uuid not null default gen_random_uuid(),
  brand public.brand_line not null default 'both',
  title text not null,
  headline text,
  summary text,
  body jsonb not null default '{}'::jsonb,
  icon text,
  hero_image text,
  related_slugs text[] not null default '{}',
  seo_title text,
  seo_description text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  needs_review boolean not null default true,
  reviewed_by uuid references public.doctors on delete set null,
  reviewed_at timestamptz,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (type, slug, locale)
);
create trigger content_pages_updated before update on public.content_pages for each row execute function public.set_updated_at();

create table public.blog_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name jsonb not null,
  description jsonb,
  brand public.brand_line not null default 'both',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  locale text not null check (locale in ('en', 'hi')),
  translation_group uuid not null default gen_random_uuid(),
  title text not null,
  excerpt text,
  cover_image text,
  cover_alt text,
  content jsonb,                -- Tiptap JSON document
  content_html text,            -- rendered HTML cache
  content_text text,            -- plain text for search and read time
  toc jsonb not null default '[]'::jsonb,
  faqs jsonb not null default '[]'::jsonb,
  reading_minutes int not null default 1,
  author_id uuid references public.doctors on delete set null,
  reviewed_by uuid references public.doctors on delete set null,
  reviewed_at date,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  seo_title text,
  seo_description text,
  tags text[] not null default '{}',
  search tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(excerpt, '') || ' ' || coalesce(content_text, ''))
  ) stored,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (slug, locale)
);
create index blog_posts_published_idx on public.blog_posts (locale, status, published_at desc);
create index blog_posts_search_idx on public.blog_posts using gin (search);
create index blog_posts_tags_idx on public.blog_posts using gin (tags);
create trigger blog_posts_updated before update on public.blog_posts for each row execute function public.set_updated_at();

create table public.blog_post_categories (
  post_id uuid not null references public.blog_posts on delete cascade,
  category_id uuid not null references public.blog_categories on delete cascade,
  primary key (post_id, category_id)
);

create table public.media (
  id uuid primary key default gen_random_uuid(),
  path text not null unique,
  url text not null,
  width int,
  height int,
  alt jsonb not null default '{}'::jsonb,
  caption jsonb not null default '{}'::jsonb,
  album text not null default 'general' check (album in ('clinic', 'events', 'blog', 'general')),
  in_gallery boolean not null default false,
  sort int not null default 0,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Feedback: testimonials, Google review snapshots, before/after cases
-- ---------------------------------------------------------------------------
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  patient_name text not null,
  display_name text not null,
  city text,
  rating smallint check (rating between 1 and 5),
  body text,
  locale text not null default 'en' check (locale in ('en', 'hi')),
  youtube_id text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  condition_slug text,
  brand public.brand_line not null default 'both',
  source text not null default 'admin' check (source in ('admin', 'feedback_form')),
  publish_consent boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  featured boolean not null default false,
  is_sample boolean not null default false,
  patient_id uuid references public.patients on delete set null,
  appointment_id uuid references public.appointments on delete set null,
  approved_by uuid references auth.users on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'approved' or publish_consent),
  check (body is not null or youtube_id is not null or rating is not null)
);
create index testimonials_status_idx on public.testimonials (status, featured);

create table public.google_review_snapshots (
  id bigserial primary key,
  fetched_at timestamptz not null default now(),
  rating numeric(2,1),
  total int,
  reviews jsonb not null default '[]'::jsonb,
  place_url text,
  error text
);

create table public.results_cases (
  id uuid primary key default gen_random_uuid(),
  brand public.brand_line not null,
  condition_slug text,
  title jsonb not null,
  summary jsonb not null default '{}'::jsonb,
  duration_weeks int check (duration_weeks is null or duration_weeks > 0),
  before_private_path text,
  after_private_path text,
  before_public_url text,
  after_public_url text,
  consent_on_file boolean not null default false,
  consent_date date,
  consent_scope text[] not null default '{}',
  consent_doc_path text,
  consent_withdrawn_at timestamptz,
  published boolean not null default false,
  published_at timestamptz,
  sort int not null default 0,
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A case can only be public with written consent on file that covers the website and was not withdrawn.
  constraint results_publish_requires_consent check (
    not published or (
      consent_on_file
      and consent_date is not null
      and consent_doc_path is not null
      and consent_withdrawn_at is null
      and 'website' = any(consent_scope)
      and before_public_url is not null
      and after_public_url is not null
    )
  )
);
create trigger results_cases_updated before update on public.results_cases for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Enquiries, notifications, settings, audit, rate limits
-- ---------------------------------------------------------------------------
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  concern text,
  message text,
  preferred_time text,
  source_page text,
  status public.enquiry_status not null default 'new',
  assigned_to uuid references public.staff (user_id) on delete set null,
  notes text,
  appointment_id uuid references public.appointments on delete set null,
  consent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index enquiries_status_idx on public.enquiries (status, created_at desc);
create trigger enquiries_updated before update on public.enquiries for each row execute function public.set_updated_at();

create table public.notification_log (
  id uuid primary key default gen_random_uuid(),
  channel public.notification_channel not null,
  template text not null,
  recipient text not null,
  appointment_id uuid references public.appointments on delete set null,
  payment_id uuid references public.payments on delete set null,
  status public.notification_status not null default 'queued',
  provider_message_id text unique,
  error text,
  payload jsonb not null default '{}'::jsonb,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index notification_log_created_idx on public.notification_log (created_at desc);
create index notification_log_appt_idx on public.notification_log (appointment_id);
create trigger notification_log_updated before update on public.notification_log for each row execute function public.set_updated_at();

create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users on delete set null,
  updated_at timestamptz not null default now()
);
create trigger settings_updated before update on public.settings for each row execute function public.set_updated_at();

create table public.audit_log (
  id bigserial primary key,
  actor_id uuid references auth.users on delete set null,
  actor_email text,
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 0
);

-- Returns true when the call is allowed, false when the limit is exceeded.
create or replace function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  v_hits int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ---------------------------------------------------------------------------
-- Booking function: expires stale holds, upserts the patient, inserts the appointment.
-- Raises exclusion_violation (23P01) when the slot is taken.
-- ---------------------------------------------------------------------------
create or replace function public.book_appointment(
  p_doctor_id uuid,
  p_service_id uuid,
  p_start_at timestamptz,
  p_mode public.consult_mode,
  p_patient_name text,
  p_phone text,
  p_email text,
  p_concern text,
  p_payment_mode public.payment_mode,
  p_source public.appointment_source,
  p_hold_minutes int,
  p_token_hash text,
  p_created_by uuid default null,
  p_rescheduled_from uuid default null
) returns public.appointments
language plpgsql volatile security definer set search_path = public as $$
declare
  v_service public.services;
  v_doctor public.doctors;
  v_patient_id uuid;
  v_end timestamptz;
  v_status public.appointment_status;
  v_row public.appointments;
begin
  select * into v_service from public.services where id = p_service_id and active;
  if not found then raise exception 'service_not_found' using errcode = 'P0002'; end if;
  select * into v_doctor from public.doctors where id = p_doctor_id and active;
  if not found then raise exception 'doctor_not_found' using errcode = 'P0002'; end if;
  if not (p_mode = any(v_service.modes)) then raise exception 'mode_not_offered' using errcode = '22023'; end if;

  -- Release holds that have run out for this doctor so they do not block the new booking.
  update public.appointments
     set status = 'expired'
   where doctor_id = p_doctor_id and status = 'held' and hold_expires_at < now();

  insert into public.patients (phone, name, email)
  values (p_phone, p_patient_name, nullif(p_email, ''))
  on conflict (phone) do update
    set name = excluded.name,
        email = coalesce(excluded.email, public.patients.email)
  returning id into v_patient_id;

  v_end := p_start_at + make_interval(mins => v_service.duration_min);
  v_status := case when p_payment_mode = 'online' and v_service.fee_paise > 0 then 'held' else 'confirmed' end;

  insert into public.appointments (
    doctor_id, service_id, patient_id, mode, start_at, end_at, block_end, status, hold_expires_at,
    source, payment_mode, fee_paise, concern, manage_token_hash, created_by, rescheduled_from
  ) values (
    p_doctor_id, p_service_id, v_patient_id, p_mode, p_start_at, v_end,
    v_end + make_interval(mins => v_doctor.buffer_min),
    v_status,
    case when v_status = 'held' then now() + make_interval(mins => p_hold_minutes) else null end,
    p_source, p_payment_mode, v_service.fee_paise, nullif(p_concern, ''), p_token_hash, p_created_by, p_rescheduled_from
  ) returning * into v_row;

  return v_row;
end $$;

-- Expire holds globally (called by pg_cron every minute).
create or replace function public.expire_stale_holds() returns int
language sql volatile security definer set search_path = public as $$
  with x as (
    update public.appointments set status = 'expired'
     where status = 'held' and hold_expires_at < now()
     returning 1
  ) select count(*)::int from x
$$;

revoke execute on function public.book_appointment from public, anon, authenticated;
revoke execute on function public.next_document_number from public, anon, authenticated;
revoke execute on function public.hit_rate_limit from public, anon, authenticated;
revoke execute on function public.expire_stale_holds from public, anon, authenticated;
grant execute on function public.book_appointment to service_role;
grant execute on function public.next_document_number to service_role;
grant execute on function public.hit_rate_limit to service_role;
grant execute on function public.expire_stale_holds to service_role;
