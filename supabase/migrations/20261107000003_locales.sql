-- Language the patient used, so WhatsApp/email messages go out in English or Hindi.
alter table public.appointments add column if not exists locale text not null default 'en' check (locale in ('en', 'hi'));
alter table public.enquiries add column if not exists locale text not null default 'en' check (locale in ('en', 'hi'));
alter table public.patients add column if not exists locale text not null default 'en' check (locale in ('en', 'hi'));

-- book_appointment gains p_locale (defaults to English for existing callers).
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
  p_rescheduled_from uuid default null,
  p_locale text default 'en'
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

  update public.appointments
     set status = 'expired'
   where doctor_id = p_doctor_id and status = 'held' and hold_expires_at < now();

  insert into public.patients (phone, name, email, locale)
  values (p_phone, p_patient_name, nullif(p_email, ''), coalesce(p_locale, 'en'))
  on conflict (phone) do update
    set name = excluded.name,
        email = coalesce(excluded.email, public.patients.email),
        locale = excluded.locale
  returning id into v_patient_id;

  v_end := p_start_at + make_interval(mins => v_service.duration_min);
  v_status := case when p_payment_mode = 'online' and v_service.fee_paise > 0 then 'held' else 'confirmed' end;

  insert into public.appointments (
    doctor_id, service_id, patient_id, mode, start_at, end_at, block_end, status, hold_expires_at,
    source, payment_mode, fee_paise, concern, manage_token_hash, created_by, rescheduled_from, locale
  ) values (
    p_doctor_id, p_service_id, v_patient_id, p_mode, p_start_at, v_end,
    v_end + make_interval(mins => v_doctor.buffer_min),
    v_status,
    case when v_status = 'held' then now() + make_interval(mins => p_hold_minutes) else null end,
    p_source, p_payment_mode, v_service.fee_paise, nullif(p_concern, ''), p_token_hash, p_created_by, p_rescheduled_from,
    coalesce(p_locale, 'en')
  ) returning * into v_row;

  return v_row;
end $$;

-- The old 14-argument overload is replaced by the 15-argument version above.
drop function if exists public.book_appointment(uuid, uuid, timestamptz, public.consult_mode, text, text, text, text, public.payment_mode, public.appointment_source, int, text, uuid, uuid);
revoke execute on function public.book_appointment from public, anon, authenticated;
grant execute on function public.book_appointment to service_role;
