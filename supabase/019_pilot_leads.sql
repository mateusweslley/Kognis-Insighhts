-- Pilot leads from the institutional landing ("Testar grátis" form).
-- A submitted form sends the lead straight into the pilot queue:
-- status starts at 'novo' and moves contatado -> onboarding -> piloto_ativo
-- (or recusado/arquivado). Versioned with the landing PR; NOT applied by
-- merging/deploying the app. Apply only after separate database
-- review/approval and pre-checks. No automatic notification in this slice:
-- leads are read in the Supabase dashboard/SQL until a notifier exists.
--
-- Rollback (manual, only if needed):
--   drop function if exists public.submit_pilot_lead(text,text,text,text,text,boolean,text);
--   drop table if exists public.pilot_leads;
begin;

create table if not exists public.pilot_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  whatsapp_normalized text not null check (whatsapp_normalized ~ '^55[0-9]{10,11}$'),
  -- md5 bucket only for the per-WhatsApp daily rate limit (no IP stored).
  whatsapp_hash text not null,
  restaurant_name text not null check (char_length(btrim(restaurant_name)) between 2 and 120),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  operation_type text not null check (operation_type in ('salao','delivery','ambos')),
  status text not null default 'novo'
    check (status in ('novo','contatado','onboarding','piloto_ativo','recusado','arquivado')),
  source text not null default 'landing' check (char_length(source) between 1 and 80),
  consent_granted boolean not null check (consent_granted),
  consent_text text not null check (char_length(consent_text) between 1 and 500),
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pilot_leads_status_created_idx
  on public.pilot_leads(status, created_at desc);
create index if not exists pilot_leads_whatsapp_hash_created_idx
  on public.pilot_leads(whatsapp_hash, created_at desc);

do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'set_updated_at') then
    drop trigger if exists pilot_leads_set_updated_at on public.pilot_leads;
    create trigger pilot_leads_set_updated_at before update on public.pilot_leads
    for each row execute function public.set_updated_at();
  end if;
end $$;

alter table public.pilot_leads enable row level security;
-- No policies on purpose: anon/authenticated cannot read or write directly.
-- The only public door is submit_pilot_lead below; reading leads requires
-- the dashboard/service role until an admin surface exists.
revoke all on table public.pilot_leads from public, anon, authenticated;

create or replace function public.submit_pilot_lead(
  p_name text,
  p_whatsapp text,
  p_restaurant text,
  p_city text,
  p_operation_type text,
  p_consent boolean,
  p_consent_text text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_whatsapp text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_hash text;
  v_existing uuid;
  v_id uuid;
begin
  if p_consent is not true then
    raise exception 'consent_required';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120
     or char_length(btrim(coalesce(p_restaurant, ''))) not between 2 and 120
     or char_length(btrim(coalesce(p_city, ''))) not between 2 and 80
     or char_length(coalesce(p_consent_text, '')) not between 1 and 500 then
    raise exception 'invalid_lead';
  end if;
  if length(v_whatsapp) > 11 and left(v_whatsapp, 2) = '55' then
    v_whatsapp := substr(v_whatsapp, 3);
  end if;
  if v_whatsapp !~ '^[1-9][0-9](9[0-9]{8}|[2-9][0-9]{7})$' then
    raise exception 'invalid_whatsapp';
  end if;
  v_whatsapp := '55' || v_whatsapp;
  if p_operation_type not in ('salao','delivery','ambos') then
    raise exception 'invalid_operation_type';
  end if;

  v_hash := md5(v_whatsapp);

  -- Same WhatsApp already in the pilot queue recently: idempotent, no dup.
  select id into v_existing
  from public.pilot_leads
  where whatsapp_hash = v_hash
    and status in ('novo','contatado','onboarding','piloto_ativo')
    and created_at > now() - interval '7 days'
  order by created_at desc
  limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  -- Simple anti-flooding: max 3 leads per WhatsApp per day, 60 per hour total.
  if (select count(*) from public.pilot_leads
      where whatsapp_hash = v_hash and created_at > now() - interval '24 hours') >= 3
     or (select count(*) from public.pilot_leads
         where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'rate_limited';
  end if;

  insert into public.pilot_leads (
    name, whatsapp_normalized, whatsapp_hash, restaurant_name, city,
    operation_type, status, source, consent_granted, consent_text
  ) values (
    btrim(p_name), v_whatsapp, v_hash, btrim(p_restaurant), btrim(p_city),
    p_operation_type, 'novo', 'landing', true, p_consent_text
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function public.submit_pilot_lead(text,text,text,text,text,boolean,text)
  is 'kognis-pilot-lead-v1';

revoke all on function public.submit_pilot_lead(text,text,text,text,text,boolean,text)
  from public;
grant execute on function public.submit_pilot_lead(text,text,text,text,text,boolean,text)
  to anon, authenticated;

commit;
