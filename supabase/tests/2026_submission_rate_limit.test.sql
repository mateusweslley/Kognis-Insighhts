-- pgTAP acceptance tests for 016_submission_rate_limit.sql.
-- Run only in a disposable Supabase test database after applying 001-016 there.
begin;

select plan(11);

insert into auth.users (id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data)
values (
  '11000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'sec03-test@example.invalid', '', '{}'::jsonb, '{}'::jsonb
);

insert into public.companies (id, owner_id, name, slug)
values ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'SEC03 tests', 'sec03-tests');

insert into public.surveys (id, company_id, title, status)
values
  ('31000000-0000-4000-8000-000000000001', '21000000-0000-4000-8000-000000000001', 'SEC03 active', 'active'),
  ('31000000-0000-4000-8000-000000000002', '21000000-0000-4000-8000-000000000001', 'SEC03 global limit', 'active');

select ok(
  has_function_privilege('anon', 'public.submit_public_survey_response(uuid,jsonb,text,text)', 'EXECUTE'),
  'anon can execute the rate-limited wrapper'
);
select ok(
  not has_function_privilege('anon', 'public.submit_public_survey_response_unrate_limited(uuid,jsonb,text,text)', 'EXECUTE'),
  'anon cannot bypass the wrapper'
);
select ok(
  not has_table_privilege('anon', 'public.public_submission_attempts', 'SELECT'),
  'anon cannot read rate-limit attempts'
);
select ok(
  not has_table_privilege('authenticated', 'public.public_submission_attempts', 'INSERT'),
  'authenticated cannot forge rate-limit attempts'
);

select public.submit_public_survey_response(
  '31000000-0000-4000-8000-000000000001',
  jsonb_build_object('name', 'Device ' || n, 'rating', 5),
  'sec03-device-' || n,
  'device-hash-a'
)
from generate_series(1, 5) as n;

select is(
  (select count(*)::integer from public.responses
   where survey_id = '31000000-0000-4000-8000-000000000001'),
  5,
  'allows five distinct submissions per device per hour'
);

select throws_ok(
  $$select public.submit_public_survey_response(
      '31000000-0000-4000-8000-000000000001',
      '{"name":"Sixth","rating":5}'::jsonb,
      'sec03-device-6',
      'device-hash-a'
    )$$,
  '54000',
  'Submission rate limit exceeded',
  'blocks the sixth distinct submission from the same device in one hour'
);

select is(
  (public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000001',
    '{"name":"Retry with another payload","rating":1}'::jsonb,
    'sec03-device-1',
    'device-hash-a'
  )->>'submitted')::boolean,
  true,
  'idempotent retry bypasses the device quota'
);

select is(
  (public.submit_public_survey_response(
    '31000000-0000-4000-8000-000000000001',
    '{"name":"Other device","rating":5}'::jsonb,
    'sec03-other-device-1',
    'device-hash-b'
  )->>'submitted')::boolean,
  true,
  'a different device is not blocked by the first device quota'
);

insert into public.public_submission_attempts (
  survey_id,
  device_bucket,
  submission_key_hash,
  created_at
)
select
  '31000000-0000-4000-8000-000000000002',
  'seeded-device-' || n,
  encode(sha256(convert_to('seeded-key-' || n, 'UTF8')), 'hex'),
  now()
from generate_series(1, 120) as n;

select throws_ok(
  $$select public.submit_public_survey_response(
      '31000000-0000-4000-8000-000000000002',
      '{"name":"Global flood","rating":5}'::jsonb,
      'sec03-global-121',
      'device-hash-c'
    )$$,
  '54000',
  'Submission rate limit exceeded',
  'blocks a survey after 120 accepted submissions in ten minutes'
);

select is(
  (select count(*)::integer from public.public_submission_attempts
   where survey_id = '31000000-0000-4000-8000-000000000001'
     and device_bucket = 'device-hash-a'),
  0,
  'does not store the supplied device hash verbatim'
);

select ok(
  (select bool_and(char_length(device_bucket) = 64)
   from public.public_submission_attempts
   where survey_id = '31000000-0000-4000-8000-000000000001'),
  'stores only hashed device buckets for app submissions'
);

select * from finish();
rollback;
