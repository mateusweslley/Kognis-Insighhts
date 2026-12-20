-- Customer profiles with separate, auditable consent.
-- Versioned with PR #8; NOT applied by merging/deploying the app.
-- Apply only after separate database review/approval and pre-checks.
begin;
create table if not exists public.customer_profiles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  whatsapp_normalized text check (whatsapp_normalized is null or whatsapp_normalized ~ '^55[0-9]{10,11}$'),
  email_normalized text check (email_normalized is null or (email_normalized = lower(email_normalized) and email_normalized ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  source text not null default 'survey_completion' check (char_length(source) between 1 and 80),
  first_survey_id uuid references public.surveys(id) on delete set null,
  opt_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (whatsapp_normalized is not null or email_normalized is not null)
);
create unique index if not exists customer_profiles_company_whatsapp_key
  on public.customer_profiles(company_id, whatsapp_normalized) where whatsapp_normalized is not null;
create unique index if not exists customer_profiles_company_email_key
  on public.customer_profiles(company_id, email_normalized) where email_normalized is not null;
create index if not exists customer_profiles_company_created_idx
  on public.customer_profiles(company_id, created_at desc);

create table if not exists public.customer_profile_consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.customer_profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  purpose text not null check (purpose in ('coupon','surveys','offers')),
  granted boolean not null,
  consent_text text not null check (char_length(consent_text) between 1 and 500),
  source text not null check (char_length(source) between 1 and 80),
  created_at timestamptz not null default now()
);
create index if not exists customer_profile_consents_profile_created_idx
  on public.customer_profile_consents(profile_id, created_at desc);

create table if not exists public.customer_profile_responses (
  profile_id uuid not null references public.customer_profiles(id) on delete cascade,
  response_id uuid not null unique references public.responses(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, response_id)
);

drop trigger if exists customer_profiles_set_updated_at on public.customer_profiles;
create trigger customer_profiles_set_updated_at before update on public.customer_profiles
for each row execute function public.set_updated_at();

alter table public.customer_profiles enable row level security;
alter table public.customer_profile_consents enable row level security;
alter table public.customer_profile_responses enable row level security;

drop policy if exists "Owners view customer profiles" on public.customer_profiles;
create policy "Owners view customer profiles" on public.customer_profiles for select to authenticated
using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
drop policy if exists "Owners update customer profiles" on public.customer_profiles;
create policy "Owners update customer profiles" on public.customer_profiles for update to authenticated
using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()))
with check (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));

drop policy if exists "Owners view customer consents" on public.customer_profile_consents;
create policy "Owners view customer consents" on public.customer_profile_consents for select to authenticated
using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
drop policy if exists "Owners insert customer consents" on public.customer_profile_consents;
create policy "Owners insert customer consents" on public.customer_profile_consents for insert to authenticated
with check (exists (
  select 1 from public.companies c
  join public.customer_profiles p on p.company_id=c.id
  where c.id=company_id and c.owner_id=auth.uid() and p.id=profile_id
));

drop policy if exists "Owners view customer profile responses" on public.customer_profile_responses;
create policy "Owners view customer profile responses" on public.customer_profile_responses for select to authenticated
using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));

revoke all on public.customer_profiles, public.customer_profile_consents, public.customer_profile_responses from public, anon;
grant select, update on public.customer_profiles to authenticated;
grant select, insert on public.customer_profile_consents to authenticated;
grant select on public.customer_profile_responses to authenticated;

create or replace function public.register_customer_profile(
  p_survey_id uuid,
  p_response_id uuid,
  p_name text,
  p_whatsapp text default null,
  p_email text default null,
  p_consents jsonb default '{}'::jsonb,
  p_consent_text text default 'customer-profile-consent-v1',
  p_source text default 'survey_completion'
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_company_id uuid;
  v_profile public.customer_profiles%rowtype;
  v_name text := btrim(coalesce(p_name,''));
  v_whatsapp text := nullif(regexp_replace(coalesce(p_whatsapp,''), '\D', '', 'g'),'');
  v_email text := nullif(lower(btrim(coalesce(p_email,''))),'');
  v_purpose text;
begin
  if char_length(v_name) not between 2 and 120
     or (v_whatsapp is null and v_email is null)
     or (v_whatsapp is not null and v_whatsapp !~ '^55[0-9]{10,11}$')
     or (v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
     or jsonb_typeof(coalesce(p_consents,'{}'::jsonb)) <> 'object'
     or not (coalesce((p_consents->>'coupon')::boolean,false)
          or coalesce((p_consents->>'surveys')::boolean,false)
          or coalesce((p_consents->>'offers')::boolean,false))
     or char_length(coalesce(p_consent_text,'')) not between 1 and 500
     or coalesce(p_source,'') <> 'survey_completion'
  then raise exception 'Invalid customer profile' using errcode='22023'; end if;

  select s.company_id into v_company_id
  from public.surveys s
  join public.responses r on r.survey_id=s.id
  where s.id=p_survey_id and s.status='active' and r.id=p_response_id
    and r.created_at >= now() - interval '24 hours';
  if v_company_id is null then
    raise exception 'Response not eligible for customer profile' using errcode='22023';
  end if;

  -- Serialize deduplication inside one company; profiles never cross companies.
  perform pg_advisory_xact_lock(hashtextextended('kognis-customer-profile:' || v_company_id::text,0));

  select * into v_profile from public.customer_profiles
  where company_id=v_company_id
    and ((v_whatsapp is not null and whatsapp_normalized=v_whatsapp)
      or (v_email is not null and email_normalized=v_email))
  order by case when whatsapp_normalized=v_whatsapp then 0 else 1 end, created_at
  limit 1 for update;

  if v_profile.id is null then
    insert into public.customer_profiles(company_id,name,whatsapp_normalized,email_normalized,source,first_survey_id)
    values(v_company_id,v_name,v_whatsapp,v_email,p_source,p_survey_id)
    returning * into v_profile;
  else
    update public.customer_profiles set
      name=v_name,
      whatsapp_normalized=coalesce(whatsapp_normalized,v_whatsapp),
      email_normalized=coalesce(email_normalized,v_email),
      opt_out_at=null
    where id=v_profile.id returning * into v_profile;
  end if;

  insert into public.customer_profile_responses(profile_id,response_id,company_id)
  values(v_profile.id,p_response_id,v_company_id)
  on conflict(response_id) do nothing;

  foreach v_purpose in array array['coupon','surveys','offers'] loop
    insert into public.customer_profile_consents(profile_id,company_id,purpose,granted,consent_text,source)
    values(v_profile.id,v_company_id,v_purpose,coalesce((p_consents->>v_purpose)::boolean,false),p_consent_text,p_source);
  end loop;

  return jsonb_build_object('profile_id',v_profile.id,'registered',true);
end;
$$;
revoke execute on function public.register_customer_profile(uuid,uuid,text,text,text,jsonb,text,text) from public;
grant execute on function public.register_customer_profile(uuid,uuid,text,text,text,jsonb,text,text) to anon, authenticated;
comment on function public.register_customer_profile(uuid,uuid,text,text,text,jsonb,text,text)
  is 'kognis-customer-profile-v1';
commit;
-- Rollback (separately reviewed): drop function register_customer_profile, then
-- customer_profile_responses, customer_profile_consents and customer_profiles.
