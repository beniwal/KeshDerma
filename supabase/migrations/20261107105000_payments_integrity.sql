-- Payments: integrity helpers for idempotent webhook processing, gap-free document numbering
-- and race-free refunds. Additive only.

-- Receipt claim (sent once per payment), payment link expiry, refund lifecycle timestamps.
alter table public.payments add column if not exists receipt_sent_at timestamptz;
alter table public.payments add column if not exists link_expires_at timestamptz;
alter table public.refunds add column if not exists processed_at timestamptz;
alter table public.refunds add column if not exists notified_at timestamptz;

create index if not exists payments_paid_idx on public.payments (paid_at desc);
create index if not exists payments_status_idx on public.payments (status, created_at desc);
create index if not exists refunds_payment_idx on public.refunds (payment_id);
create index if not exists refunds_created_idx on public.refunds (created_at desc);

-- One invoice per payment and one credit note per refund, even under concurrent webhooks.
create unique index if not exists invoices_one_per_payment
  on public.invoices (payment_id) where kind = 'invoice' and payment_id is not null;
create unique index if not exists invoices_one_per_refund
  on public.invoices (refund_id) where kind = 'credit_note' and refund_id is not null;

-- ---------------------------------------------------------------------------
-- Issue an invoice (per payment) or credit note (per refund) atomically.
-- Locks the source row, returns the existing document when there is one, otherwise takes the next
-- number in the series and inserts it in the same transaction, so numbers have no gaps.
-- Returns {"created": bool, "invoice": <row>}.
-- ---------------------------------------------------------------------------
create or replace function public.issue_document(
  p_kind text,
  p_series text,
  p_fy text,
  p_prefix text,
  p_payment_id uuid,
  p_refund_id uuid,
  p_doc jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_row public.invoices;
  v_seq int;
begin
  if p_kind not in ('invoice', 'credit_note') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;

  if p_kind = 'invoice' then
    if p_payment_id is null then raise exception 'payment_required' using errcode = '22023'; end if;
    perform 1 from public.payments where id = p_payment_id for update;
    if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
    select * into v_row from public.invoices where payment_id = p_payment_id and kind = 'invoice' limit 1;
  else
    if p_refund_id is null then raise exception 'refund_required' using errcode = '22023'; end if;
    perform 1 from public.refunds where id = p_refund_id for update;
    if not found then raise exception 'refund_not_found' using errcode = 'P0002'; end if;
    select * into v_row from public.invoices where refund_id = p_refund_id and kind = 'credit_note' limit 1;
  end if;

  if v_row.id is not null then
    return jsonb_build_object('created', false, 'invoice', to_jsonb(v_row));
  end if;

  v_seq := public.next_document_number(p_series, p_fy);

  insert into public.invoices (
    number, series, fy, seq, kind, original_invoice_id, payment_id, refund_id, appointment_id, patient_id,
    seller, bill_to, place_of_supply, line_items, subtotal_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
    issued_at
  ) values (
    p_prefix || lpad(v_seq::text, 4, '0'),
    p_series,
    p_fy,
    v_seq,
    p_kind,
    nullif(p_doc->>'original_invoice_id', '')::uuid,
    p_payment_id,
    p_refund_id,
    nullif(p_doc->>'appointment_id', '')::uuid,
    nullif(p_doc->>'patient_id', '')::uuid,
    coalesce(p_doc->'seller', '{}'::jsonb),
    coalesce(p_doc->'bill_to', '{}'::jsonb),
    p_doc->>'place_of_supply',
    coalesce(p_doc->'line_items', '[]'::jsonb),
    (p_doc->>'subtotal_paise')::int,
    coalesce((p_doc->>'cgst_paise')::int, 0),
    coalesce((p_doc->>'sgst_paise')::int, 0),
    coalesce((p_doc->>'igst_paise')::int, 0),
    (p_doc->>'total_paise')::int,
    coalesce((p_doc->>'issued_at')::timestamptz, now())
  ) returning * into v_row;

  return jsonb_build_object('created', true, 'invoice', to_jsonb(v_row));
end $$;

-- ---------------------------------------------------------------------------
-- Reserve a refund before calling the payment provider, so two concurrent cancellations or clicks
-- can never refund more than was paid. Either an explicit amount, or a target total refunded
-- (e.g. 50% of the payment) from which the already-refunded amount is subtracted.
-- Returns the new pending refunds row, or no rows when there is nothing left to refund.
-- ---------------------------------------------------------------------------
create or replace function public.reserve_refund(
  p_payment_id uuid,
  p_amount int,
  p_target_total int,
  p_reason text,
  p_created_by uuid
) returns setof public.refunds
language plpgsql volatile security definer set search_path = public as $$
declare
  v_pay public.payments;
  v_done int;
  v_amount int;
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0002'; end if;
  if v_pay.status not in ('captured', 'partially_refunded') then
    raise exception 'payment_not_refundable' using errcode = '22023';
  end if;

  select coalesce(sum(amount_paise), 0)::int into v_done
    from public.refunds where payment_id = p_payment_id and status <> 'failed';

  if p_target_total is not null then
    v_amount := least(greatest(p_target_total, 0), v_pay.amount_paise) - v_done;
  else
    v_amount := p_amount;
  end if;

  if v_amount is null or v_amount <= 0 then
    return;
  end if;
  if v_done + v_amount > v_pay.amount_paise then
    raise exception 'refund_exceeds_payment' using errcode = '22023';
  end if;

  return query
    insert into public.refunds (payment_id, amount_paise, status, reason, created_by)
    values (p_payment_id, v_amount, 'pending', left(p_reason, 500), p_created_by)
    returning *;
end $$;

-- Recompute payments.refunded_paise (initiated, not failed) and the refund status from refunds.
create or replace function public.sync_payment_refunds(p_payment_id uuid) returns setof public.payments
language sql volatile security definer set search_path = public as $$
  update public.payments p
     set refunded_paise = s.total,
         status = case
           when p.status not in ('captured', 'partially_refunded', 'refunded') then p.status
           when s.total >= p.amount_paise then 'refunded'::public.payment_status
           when s.total > 0 then 'partially_refunded'::public.payment_status
           else 'captured'::public.payment_status
         end
    from (
      select coalesce(sum(r.amount_paise), 0)::int as total
        from public.refunds r
       where r.payment_id = p_payment_id and r.status <> 'failed'
    ) s
   where p.id = p_payment_id
  returning p.*
$$;

-- Record a failed payment attempt. Counts each provider payment once (webhook replays do not
-- double count) and never downgrades a captured payment or a different authorized attempt.
create or replace function public.record_payment_failure(
  p_id uuid,
  p_provider_payment_id text,
  p_reason text
) returns setof public.payments
language sql volatile security definer set search_path = public as $$
  update public.payments
     set attempts = attempts + case
           when status = 'failed' and razorpay_payment_id is not distinct from p_provider_payment_id then 0
           else 1
         end,
         status = 'failed',
         razorpay_payment_id = coalesce(p_provider_payment_id, razorpay_payment_id),
         failure_reason = left(p_reason, 500)
   where id = p_id
     and (status in ('created', 'failed')
          or (status = 'authorized' and razorpay_payment_id = p_provider_payment_id))
  returning *
$$;

revoke execute on function public.issue_document from public, anon, authenticated;
revoke execute on function public.reserve_refund from public, anon, authenticated;
revoke execute on function public.sync_payment_refunds from public, anon, authenticated;
revoke execute on function public.record_payment_failure from public, anon, authenticated;
grant execute on function public.issue_document to service_role;
grant execute on function public.reserve_refund to service_role;
grant execute on function public.sync_payment_refunds to service_role;
grant execute on function public.record_payment_failure to service_role;
