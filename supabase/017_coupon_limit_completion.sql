-- Customizable coupon limit: explain a reached limit without failing the response.
--
-- IMPORTANT: versioned with PR #7, but NOT applied by merging/deploying the app.
-- Apply only after separate database review/approval. Requires 016 already applied.
-- The existing internal RPC already enforces campaigns.max_claims_total while
-- holding the campaign row FOR UPDATE, so concurrent submissions cannot issue
-- beyond the limit. This migration only enriches a successful no-reward result
-- with reward_status='out_of_stock' and a friendly completion message.

begin;

do $$
begin
  if to_regprocedure('public.submit_public_survey_response_unrate_limited(uuid,jsonb,text,text)') is null then
    raise exception 'Expected 016 wrapper/internal RPC before applying 017';
  end if;
end;
$$;

create or replace function public.enrich_coupon_limit_result(
  p_survey_id uuid,
  p_result jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_campaign record;
  v_active_claims_count integer;
begin
  if p_result is null
     or coalesce((p_result->>'submitted')::boolean, false) is not true
  then
    return p_result;
  end if;

  if p_result->'reward' is not null and p_result->'reward' <> 'null'::jsonb then
    return p_result || jsonb_build_object('reward_status', 'issued');
  end if;

  select c.id, c.max_claims_total
    into v_campaign
  from public.campaigns c
  join public.surveys s on s.id = p_survey_id and s.company_id = c.company_id
  where c.status = 'active'
    and c.max_claims_total is not null
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at > now())
    and exists (
      select 1 from public.campaign_rewards rw where rw.campaign_id = c.id
    )
    and (
      exists (
        select 1 from public.campaign_surveys cs
        where cs.campaign_id = c.id and cs.survey_id = p_survey_id
      )
      or c.survey_id = p_survey_id
    )
  order by
    case when exists (
      select 1 from public.campaign_surveys cs
      where cs.campaign_id = c.id and cs.survey_id = p_survey_id
    ) then 0 else 1 end,
    c.created_at desc
  limit 1;

  if v_campaign.id is null then
    return p_result;
  end if;

  select count(*) into v_active_claims_count
  from public.campaign_claims cc
  where cc.campaign_id = v_campaign.id
    and cc.status <> 'voided';

  if v_active_claims_count >= v_campaign.max_claims_total then
    return p_result || jsonb_build_object(
      'reward_status', 'out_of_stock',
      'completion_message',
      'Obrigado! Sua resposta foi registrada. Os cupons desta campanha já acabaram, mas sua opinião chegou para a equipe.'
    );
  end if;

  return p_result;
end;
$$;

revoke execute on function public.enrich_coupon_limit_result(uuid, jsonb)
  from public, anon, authenticated, service_role;

create or replace function public.submit_public_survey_response(
  p_survey_id uuid,
  p_answers jsonb,
  p_submission_key text,
  p_device_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_submission_key text := nullif(btrim(p_submission_key), '');
  v_device_hash text := nullif(btrim(p_device_hash), '');
  v_device_bucket text;
  v_now timestamptz;
  v_device_hour_count integer;
  v_device_day_count integer;
  v_survey_ten_minute_count integer;
  v_survey_hour_count integer;
begin
  -- Preserve the validated function's errors for malformed keys, inactive
  -- surveys, and idempotent retries. Those paths do not consume quota.
  if p_survey_id is null
     or v_submission_key is null
     or char_length(v_submission_key) > 128
     or v_submission_key !~ '^[A-Za-z0-9_-]+$'
     or (v_device_hash is not null and octet_length(v_device_hash) > 256)
     or p_answers is null
     or jsonb_typeof(p_answers) is distinct from 'object'
     or octet_length(p_answers::text) > 1048576
     or not exists (
       select 1
       from public.surveys s
       where s.id = p_survey_id
         and s.status = 'active'
     )
     or exists (
       select 1
       from public.responses r
       where r.survey_id = p_survey_id
         and r.submission_key = v_submission_key
     )
  then
    return public.enrich_coupon_limit_result(p_survey_id, public.submit_public_survey_response_unrate_limited(
      p_survey_id,
      p_answers,
      p_submission_key,
      p_device_hash
    ));
  end if;

  -- Serialize quota decisions per survey. This prevents concurrent requests
  -- from all observing the same pre-limit count.
  perform set_config('lock_timeout', '3s', true);
  perform pg_advisory_xact_lock(
    hashtextextended('kognis-submission-rate-limit:' || p_survey_id::text, 0)
  );

  v_now := clock_timestamp();

  -- A concurrent identical submission may have completed while this request
  -- waited for the lock. Preserve idempotency before checking quota.
  if exists (
    select 1
    from public.responses r
    where r.survey_id = p_survey_id
      and r.submission_key = v_submission_key
  ) then
    return public.enrich_coupon_limit_result(p_survey_id, public.submit_public_survey_response_unrate_limited(
      p_survey_id,
      p_answers,
      p_submission_key,
      p_device_hash
    ));
  end if;

  delete from public.public_submission_attempts
  where survey_id = p_survey_id
    and created_at < v_now - interval '7 days';

  v_device_bucket := case
    when v_device_hash is null then 'missing-device'
    else encode(sha256(convert_to(v_device_hash, 'UTF8')), 'hex')
  end;

  select
    count(*) filter (where created_at >= v_now - interval '1 hour'),
    count(*) filter (where created_at >= v_now - interval '24 hours')
  into v_device_hour_count, v_device_day_count
  from public.public_submission_attempts
  where survey_id = p_survey_id
    and device_bucket = v_device_bucket
    and created_at >= v_now - interval '24 hours';

  select
    count(*) filter (where created_at >= v_now - interval '10 minutes'),
    count(*) filter (where created_at >= v_now - interval '1 hour')
  into v_survey_ten_minute_count, v_survey_hour_count
  from public.public_submission_attempts
  where survey_id = p_survey_id
    and created_at >= v_now - interval '1 hour';

  if (v_device_hash is not null and (
        v_device_hour_count >= 5 or v_device_day_count >= 20
      ))
     or (v_device_hash is null and v_device_hour_count >= 20)
     or v_survey_ten_minute_count >= 120
     or v_survey_hour_count >= 600
  then
    raise exception 'Submission rate limit exceeded'
      using errcode = '54000';
  end if;

  insert into public.public_submission_attempts (
    survey_id,
    device_bucket,
    submission_key_hash,
    created_at
  ) values (
    p_survey_id,
    v_device_bucket,
    encode(sha256(convert_to(v_submission_key, 'UTF8')), 'hex'),
    v_now
  );

  return public.enrich_coupon_limit_result(p_survey_id, public.submit_public_survey_response_unrate_limited(
    p_survey_id,
    p_answers,
    p_submission_key,
    p_device_hash
  ));
end;
$$;

comment on function public.submit_public_survey_response(uuid, jsonb, text, text)
  is 'kognis-rate-limit-wrapper-v1+coupon-limit-v1';

revoke execute on function
  public.submit_public_survey_response_unrate_limited(uuid, jsonb, text, text)
  from public, anon, authenticated, service_role;

revoke execute on function
  public.submit_public_survey_response(uuid, jsonb, text, text)
  from public;

grant execute on function
  public.submit_public_survey_response(uuid, jsonb, text, text)
  to anon, authenticated;

create or replace function public.guard_campaign_coupon_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_active_claims_count integer;
begin
  if new.max_claims_total is not null then
    select count(*) into v_active_claims_count
    from public.campaign_claims cc
    where cc.campaign_id = new.id
      and cc.status <> 'voided';

    if new.max_claims_total < v_active_claims_count then
      raise exception 'Coupon limit cannot be below issued claims'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_campaign_coupon_limit()
  from public, anon, authenticated, service_role;

drop trigger if exists campaigns_guard_coupon_limit on public.campaigns;
create trigger campaigns_guard_coupon_limit
before insert or update of max_claims_total on public.campaigns
for each row execute function public.guard_campaign_coupon_limit();

commit;

-- Rollback: re-apply the wrapper definition from 016 and drop
-- public.enrich_coupon_limit_result(uuid, jsonb), drop trigger
-- campaigns_guard_coupon_limit and public.guard_campaign_coupon_limit(),
-- as a separately reviewed change.
