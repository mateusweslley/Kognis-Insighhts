-- SEC-03: anti-flooding for public survey submissions.
--
-- IMPORTANT: this file is versioned with the pilot-readiness PR, but it is
-- not applied by merging or deploying the application. Apply it only after a
-- separate database review/approval, in a controlled window, and after
-- confirming that the current submit_public_survey_response implementation is
-- the validated 012 function (plus the 015 grants).
--
-- Design:
-- - The browser calls the public RPC directly, so a Next.js-only limit would
--   be bypassable. Enforcement therefore lives in the database RPC.
-- - The validated implementation is preserved by renaming it to
--   submit_public_survey_response_unrate_limited and revoking client EXECUTE.
-- - A same-signature SECURITY DEFINER wrapper applies limits and then calls
--   the preserved implementation. Existing clients keep the same contract.
-- - Only distinct submissions that reach the preserved implementation are
--   counted. Idempotent retries of an already stored submission bypass the
--   limit. Validation failures roll back with the RPC transaction and are not
--   counted; this protects stored responses/coupons from valid-payload
--   flooding, but it is not a general HTTP/WAF rate limit.
-- - Limits: 5 accepted submissions per survey+device/hour, 20/day;
--   submissions without a device hash share a stricter 20/hour bucket;
--   120 accepted submissions per survey/10 minutes and 600/hour overall.
-- - Device and submission identifiers are hashed again before storage. No IP
--   address or user agent is stored. Attempt rows are opportunistically
--   removed after 7 days for the survey being submitted to.

begin;

create table if not exists public.public_submission_attempts (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  device_bucket text not null,
  submission_key_hash text not null,
  created_at timestamptz not null default now(),
  constraint public_submission_attempts_device_bucket_length
    check (char_length(device_bucket) between 1 and 128),
  constraint public_submission_attempts_submission_key_hash_length
    check (char_length(submission_key_hash) = 64)
);

create index if not exists public_submission_attempts_survey_created_idx
  on public.public_submission_attempts (survey_id, created_at desc);

create index if not exists public_submission_attempts_survey_device_created_idx
  on public.public_submission_attempts (survey_id, device_bucket, created_at desc);

alter table public.public_submission_attempts enable row level security;
revoke all privileges on table public.public_submission_attempts
  from public, anon, authenticated;

do $$
declare
  v_current_oid oid;
  v_unrate_limited_oid oid;
  v_current_comment text;
begin
  select p.oid, obj_description(p.oid, 'pg_proc')
    into v_current_oid, v_current_comment
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'submit_public_survey_response'
    and pg_get_function_identity_arguments(p.oid) =
      'p_survey_id uuid, p_answers jsonb, p_submission_key text, p_device_hash text';

  select p.oid
    into v_unrate_limited_oid
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'submit_public_survey_response_unrate_limited'
    and pg_get_function_identity_arguments(p.oid) =
      'p_survey_id uuid, p_answers jsonb, p_submission_key text, p_device_hash text';

  if v_current_oid is null then
    raise exception 'Expected public.submit_public_survey_response(uuid,jsonb,text,text) to exist before applying 016';
  end if;

  if v_unrate_limited_oid is null then
    alter function public.submit_public_survey_response(uuid, jsonb, text, text)
      rename to submit_public_survey_response_unrate_limited;
  elsif v_current_comment is distinct from 'kognis-rate-limit-wrapper-v1' then
    raise exception 'Ambiguous submission RPC state: both wrapper target and an unmarked public function exist';
  end if;
end;
$$;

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
    return public.submit_public_survey_response_unrate_limited(
      p_survey_id,
      p_answers,
      p_submission_key,
      p_device_hash
    );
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
    return public.submit_public_survey_response_unrate_limited(
      p_survey_id,
      p_answers,
      p_submission_key,
      p_device_hash
    );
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

  return public.submit_public_survey_response_unrate_limited(
    p_survey_id,
    p_answers,
    p_submission_key,
    p_device_hash
  );
end;
$$;

comment on function public.submit_public_survey_response(uuid, jsonb, text, text)
  is 'kognis-rate-limit-wrapper-v1';

revoke execute on function
  public.submit_public_survey_response_unrate_limited(uuid, jsonb, text, text)
  from public, anon, authenticated, service_role;

revoke execute on function
  public.submit_public_survey_response(uuid, jsonb, text, text)
  from public;

grant execute on function
  public.submit_public_survey_response(uuid, jsonb, text, text)
  to anon, authenticated;

commit;

-- Rollback (run only as a separately reviewed database change):
-- begin;
-- drop function public.submit_public_survey_response(uuid, jsonb, text, text);
-- alter function public.submit_public_survey_response_unrate_limited(uuid, jsonb, text, text)
--   rename to submit_public_survey_response;
-- revoke execute on function public.submit_public_survey_response(uuid, jsonb, text, text)
--   from public;
-- grant execute on function public.submit_public_survey_response(uuid, jsonb, text, text)
--   to anon, authenticated;
-- drop table public.public_submission_attempts;
-- commit;
