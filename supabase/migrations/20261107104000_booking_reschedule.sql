-- Booking: atomic reschedule.
-- Moving an appointment must, in one transaction:
--   1. cancel the old row (frees its slot for the exclusion constraint and its unique manage token hash),
--   2. book the new start through book_appointment (same patient, service, mode, payment mode, locale),
--   3. keep the confirmed status and the original fee when the old booking was confirmed/paid,
--   4. move payments and invoices to the new row.
-- If the new slot is taken, book_appointment raises 23P01 and everything rolls back, so the patient
-- never loses their original time.

create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_new_start timestamptz,
  p_hold_minutes int,
  p_actor uuid default null,
  p_cancelled_by text default 'patient'
) returns public.appointments
language plpgsql volatile security definer set search_path = public as $$
declare
  v_old public.appointments;
  v_patient public.patients;
  v_new public.appointments;
begin
  select * into v_old from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment_not_found' using errcode = 'P0002'; end if;
  if v_old.status not in ('held', 'confirmed') then
    raise exception 'not_reschedulable' using errcode = '22023';
  end if;
  if v_old.status = 'held' and v_old.hold_expires_at is not null and v_old.hold_expires_at < now() then
    raise exception 'hold_expired' using errcode = '22023';
  end if;

  select * into v_patient from public.patients where id = v_old.patient_id;

  update public.appointments
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = coalesce(p_cancelled_by, 'patient'),
         cancel_reason = 'rescheduled',
         manage_token_hash = null,
         hold_expires_at = null
   where id = v_old.id;

  v_new := public.book_appointment(
    v_old.doctor_id,
    v_old.service_id,
    p_new_start,
    v_old.mode,
    v_patient.name,
    v_patient.phone,
    coalesce(v_patient.email, ''),
    coalesce(v_old.concern, ''),
    v_old.payment_mode,
    v_old.source,
    p_hold_minutes,
    v_old.manage_token_hash,
    coalesce(p_actor, v_old.created_by),
    v_old.id,
    v_old.locale
  );

  update public.appointments
     set status = case when v_old.status = 'confirmed' then 'confirmed'::public.appointment_status else v_new.status end,
         hold_expires_at = case when v_old.status = 'confirmed' then null else v_new.hold_expires_at end,
         fee_paise = v_old.fee_paise,
         internal_notes = v_old.internal_notes
   where id = v_new.id
   returning * into v_new;

  update public.payments set appointment_id = v_new.id where appointment_id = v_old.id;
  update public.invoices set appointment_id = v_new.id where appointment_id = v_old.id;

  return v_new;
end $$;

revoke execute on function public.reschedule_appointment from public, anon, authenticated;
grant execute on function public.reschedule_appointment to service_role;
