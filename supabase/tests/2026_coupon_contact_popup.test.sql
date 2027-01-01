-- pgTAP acceptance tests for 024_coupon_contact_popup.sql.
-- Run only in a disposable Supabase test database after applying 001-024 there.
-- The scenarios run inside one transaction and roll back at the end.
begin;
select plan(17);

insert into auth.users (id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
values ('11000000-0000-4000-8000-000000000024', 'authenticated', 'authenticated',
        'coupon@example.invalid', '', '{}', '{}');
insert into public.companies (id, owner_id, name, slug)
values ('21000000-0000-4000-8000-000000000024', '11000000-0000-4000-8000-000000000024',
        'Coupon', 'coupon-024');
insert into public.surveys (id, company_id, title, status) values
  ('31000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000024', 'Optional', 'active'),
  ('31000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000024', 'Required', 'active'),
  ('31000000-0000-4000-8000-000000000003', '21000000-0000-4000-8000-000000000024', 'Stock', 'active'),
  ('31000000-0000-4000-8000-000000000004', '21000000-0000-4000-8000-000000000024', 'No campaign', 'active');
insert into public.survey_questions (id, survey_id, type, title, required, position, options) values
  ('41000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', 'rating', 'Rating', true, 1, '[]'),
  ('41000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000002', 'rating', 'Rating', true, 1, '[]'),
  ('41000000-0000-4000-8000-000000000003', '31000000-0000-4000-8000-000000000003', 'rating', 'Rating', true, 1, '[]'),
  ('41000000-0000-4000-8000-000000000004', '31000000-0000-4000-8000-000000000004', 'rating', 'Rating', true, 1, '[]');
insert into public.campaigns (id, company_id, survey_id, name, status, max_claims_total)
values ('61000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000024',
        '31000000-0000-4000-8000-000000000001', 'Optional', 'active', 10);
insert into public.campaigns (
  id, company_id, survey_id, name, status, max_claims_total,
  identity_requirement, contact_capture_mode, coupon_requires_contact
) values
  ('61000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000024',
   '31000000-0000-4000-8000-000000000002', 'Required', 'active', 10, 'email', 'both', true),
  ('61000000-0000-4000-8000-000000000003', '21000000-0000-4000-8000-000000000024',
   '31000000-0000-4000-8000-000000000003', 'Stock', 'active', 1, 'none', 'phone', false);
insert into public.campaign_surveys (campaign_id, survey_id) values
  ('61000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001'),
  ('61000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000002'),
  ('61000000-0000-4000-8000-000000000003', '31000000-0000-4000-8000-000000000003');
insert into public.campaign_rewards (campaign_id, type, title, value, code_mode) values
  ('61000000-0000-4000-8000-000000000001', 'percentage', '10% OFF', 10, 'unique'),
  ('61000000-0000-4000-8000-000000000002', 'percentage', '15% OFF', 15, 'unique'),
  ('61000000-0000-4000-8000-000000000003', 'percentage', '20% OFF', 20, 'unique');

select is(
  (select contact_capture_mode || ':' || coupon_requires_contact::text
   from public.campaigns where id = '61000000-0000-4000-8000-000000000001'),
  'phone:false',
  'new campaign defaults to phone and releases coupon without registration'
);
select throws_ok(
  $$update public.campaigns
    set identity_requirement = 'email', contact_capture_mode = 'phone',
        coupon_requires_contact = false
    where id = '61000000-0000-4000-8000-000000000001'$$,
  '23514',
  null,
  'contradictory identity/contact combination is rejected'
);
select is(
  (public.get_public_survey_reward_config('31000000-0000-4000-8000-000000000004')
    ->>'reward_available')::boolean,
  false,
  'survey without active reward campaign does not promise a coupon'
);

do $$
declare r jsonb; f jsonb; tok text; code1 text;
begin
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000001',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000001":5}}',
    'opt-1', 'dev-opt-1');
  if r->>'reward_status' <> 'pending_contact' or r->'reward' <> 'null'::jsonb then
    raise exception 'optional submission was not pending without reward: %', r;
  end if;
  tok := r#>>'{pending_claim,token}';
  if exists (
    select 1 from public.campaign_claims
    where response_id = (r->>'response_id')::uuid
      and (code is not null or claim_token is not null or claim_token_hash is null)
  ) then
    raise exception 'pending claim leaked or stored a code/token';
  end if;
  update public.campaigns
  set contact_capture_mode = 'email', coupon_requires_contact = true
  where id = '61000000-0000-4000-8000-000000000001';
  f := public.finalize_coupon_claim(tok, 'skip');
  if f->>'status' <> 'issued' or f#>>'{reward,code}' is null then
    raise exception 'optional skip did not issue from snapshot: %', f;
  end if;
  code1 := f#>>'{reward,code}';
  f := public.finalize_coupon_claim(tok, 'skip');
  if f#>>'{reward,code}' <> code1 then
    raise exception 'finalization was not idempotent';
  end if;
  update public.campaigns
  set contact_capture_mode = 'phone', coupon_requires_contact = false
  where id = '61000000-0000-4000-8000-000000000001';
end $$;
select ok(true, 'pending claim has no code and optional skip issues from policy snapshot');
select ok(true, 'repeating finalization returns the same coupon');

do $$
declare r jsonb; f jsonb; tok text;
begin
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000002',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000002":5}}',
    'req-skip', 'dev-req-1');
  tok := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(tok, 'skip');
  if f->>'status' <> 'skipped_no_coupon' or f->'reward' <> 'null'::jsonb then
    raise exception 'required skip issued a coupon: %', f;
  end if;
end $$;
select ok(true, 'skip with required contact cancels without a code');

do $$
declare r jsonb; f jsonb; tok text;
begin
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000002',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000002":4}}',
    'req-contact', 'dev-req-2');
  tok := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(tok, 'contact', null, '(85) 99999-0001', 'Ana@Example.com', false);
  if f->>'status' <> 'issued' then raise exception 'required contact failed: %', f; end if;
  if not exists (
    select 1 from public.customer_profiles
    where email_normalized = 'ana@example.com' and name is null
  ) then
    raise exception 'blank name was not stored as null';
  end if;
  if exists (
    select 1 from public.customer_profile_consents c
    join public.customer_profiles p on p.id = c.profile_id
    where p.email_normalized = 'ana@example.com' and c.purpose = 'offers'
  ) then
    raise exception 'offers consent was recorded by omission';
  end if;

  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000002',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000002":3}}',
    'req-dupe', 'dev-req-3');
  tok := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(tok, 'contact', 'Ana', '85999990001', 'ana@example.com', true);
  if f->>'status' <> 'already_claimed' or f->'reward' <> 'null'::jsonb then
    raise exception 'duplicate identity was not blocked: %', f;
  end if;
end $$;
select ok(true, 'contact with blank name issues and stores a null profile name');
select ok(true, 'coupon contact does not record offers consent by omission');
select ok(true, 'duplicate identity returns already_claimed without a code');

do $$
declare r jsonb; f jsonb; tok text; tok2 text;
begin
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000003',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000003":5}}',
    'stock-1', 'dev-stock-1');
  tok := r#>>'{pending_claim,token}';
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000003',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000003":5}}',
    'stock-2', 'dev-stock-2');
  if r->>'reward_status' <> 'out_of_stock' then
    raise exception 'pending reservation did not count for stock: %', r;
  end if;
  update public.campaign_claims
  set pending_expires_at = now() - interval '1 minute'
  where campaign_id = '61000000-0000-4000-8000-000000000003'
    and status = 'pending_contact';
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000003',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000003":5}}',
    'stock-3', 'dev-stock-3');
  if r->>'reward_status' <> 'pending_contact' then
    raise exception 'expired reservation did not free stock: %', r;
  end if;
  tok2 := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(tok, 'contact', null, '85999990002', null, false);
  if f->>'status' <> 'expired' then raise exception 'expired token finalized: %', f; end if;

  insert into public.customer_profiles (company_id, name, whatsapp_normalized, source, opt_out_at)
  values ('21000000-0000-4000-8000-000000000024', 'Bia', '5585999990003', 'test', now());
  f := public.finalize_coupon_claim(tok2, 'contact', null, '85999990003', null, false);
  if f->>'status' <> 'issued' then raise exception 'opt-out contact failed: %', f; end if;
  if not exists (
    select 1 from public.customer_profiles
    where whatsapp_normalized = '5585999990003' and opt_out_at is not null
  ) then
    raise exception 'coupon contact reactivated offers by omission';
  end if;
end $$;
select ok(true, 'pending reservation counts temporarily for stock');
select ok(true, 'expired reservation frees stock and its token returns expired');
select ok(true, 'coupon contact preserves opt-out without explicit offers consent');

do $$
declare r jsonb; f jsonb; tok text;
begin
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000001',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000001":5}}',
    'opt-offers', 'dev-opt-2');
  tok := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(tok, 'contact', null, '85999990003', null, true);
  if f->>'status' <> 'issued' then raise exception 'offers contact failed: %', f; end if;
  if not exists (
    select 1 from public.customer_profiles
    where whatsapp_normalized = '5585999990003' and opt_out_at is null
  ) then
    raise exception 'explicit offers consent did not reactivate profile';
  end if;
  if not exists (
    select 1 from public.customer_profile_consents c
    join public.customer_profiles p on p.id = c.profile_id
    where p.whatsapp_normalized = '5585999990003'
      and c.purpose = 'offers' and c.granted
  ) then
    raise exception 'explicit offers consent was not recorded';
  end if;
end $$;
select ok(true, 'explicit offers consent is recorded separately and clears opt-out');

do $$
declare r jsonb; f jsonb; tok text;
begin
  insert into public.customer_profiles (company_id, name, whatsapp_normalized, source)
  values ('21000000-0000-4000-8000-000000000024', 'Phone Owner', '5585999990010', 'test');
  insert into public.customer_profiles (company_id, name, email_normalized, source)
  values ('21000000-0000-4000-8000-000000000024', 'Email Owner', 'owner@example.com', 'test');
  r := public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000002',
    '{"mode":"dynamic","answers":{"41000000-0000-4000-8000-000000000002":5}}',
    'req-conflict', 'dev-req-4');
  tok := r#>>'{pending_claim,token}';
  f := public.finalize_coupon_claim(
    tok, 'contact', null, '85999990010', 'owner@example.com', false);
  if f->>'status' <> 'contact_conflict' then
    raise exception 'phone/email from different profiles was merged: %', f;
  end if;
  if not exists (
    select 1 from public.campaign_claims
    where response_id = (r->>'response_id')::uuid and status = 'pending_contact'
  ) then
    raise exception 'contact conflict did not preserve the reservation';
  end if;
end $$;
select ok(true, 'phone and email from different profiles conflict without merging');

select ok(
  has_function_privilege('anon', 'public.finalize_coupon_claim(text,text,text,text,text,boolean,text)', 'EXECUTE')
  and has_function_privilege('anon', 'public.get_public_survey_reward_config(uuid)', 'EXECUTE'),
  'anon can execute only the public config/finalization RPCs'
);
select ok(
  not has_function_privilege('anon', 'public.submit_public_survey_response_unrate_limited(uuid,jsonb,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.coupon_claim_public_result(uuid,boolean)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.expire_pending_coupon_claims(uuid)', 'EXECUTE'),
  'anon cannot execute internal submission/helper functions'
);
select ok(
  not has_table_privilege('anon', 'public.campaign_claims', 'SELECT')
  and not has_table_privilege('anon', 'public.customer_profiles', 'SELECT'),
  'anon cannot read claims or profiles directly'
);

select * from finish();
rollback;
