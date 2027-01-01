-- 024_coupon_contact_popup.sql
-- Pop-up de contato pelo cupom: reserva pendente + finalização idempotente.
--
-- IMPORTANTE: versionada com o PR; NÃO é aplicada por merge/deploy.
-- Aplicar somente após revisão/aprovação separada, backup/PITR confirmado e
-- pré-checks abaixo em janela controlada. Requer 009, 011, 012, 016, 017,
-- 018 e 022 aplicadas (a função interna validada, o wrapper de rate limit,
-- perfis/consentimentos e privilégios mínimos precisam existir).
--
-- Desenho:
-- - campaigns ganha contact_capture_mode (phone/email/both, padrão phone) e
--   coupon_requires_contact (padrão false = libera sem cadastro).
-- - Campanhas antigas com identity_requirement email/phone são migradas para
--   exigir contato e pedir o campo correspondente; sem isso a combinação
--   seria contraditória.
-- - submit_public_survey_response continua com rate limit (016/017). A função
--   interna validada (012) é substituída por uma versão que salva a resposta
--   e cria campaign_claims.status='pending_contact' SEM código. O token de
--   finalização tem 32 bytes aleatórios e só o SHA-256 fica no banco.
-- - finalize_coupon_claim valida a fotografia da política/modo/identidade/
--   recompensa gravada na reserva, cria/vincula perfil quando há contato e só
--   então emite/devolve o código. Skip opcional emite anonimamente; skip com
--   contato exigido cancela sem código. Repetição devolve o mesmo resultado.
-- - Reserva expira em 30 minutos, conta para estoque enquanto válida e é
--   anulada preguiçosamente em submissão/finalização da mesma campanha.
-- - Nome do perfil passa a ser opcional de verdade (null, sem nome fictício).
-- - Contato pelo cupom registra consentimento 'coupon'. 'offers' só é gravado
--   quando a caixa separada é marcada; opt_out_at só é limpo nesse caso.

begin;

do $$
begin
  if to_regprocedure('public.submit_public_survey_response_unrate_limited(uuid,jsonb,text,text)') is null then
    raise exception 'Expected 016/017 internal submission RPC before applying 024';
  end if;
  if to_regprocedure('public.register_customer_profile(uuid,uuid,text,text,text,jsonb,text,text)') is null then
    raise exception 'Expected 018 register_customer_profile before applying 024';
  end if;
  if to_regclass('public.campaign_claims') is null
     or to_regclass('public.customer_profiles') is null then
    raise exception 'Expected campaign_claims and customer_profiles before applying 024';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Configuração por campanha
-- ---------------------------------------------------------------------------
alter table public.campaigns
  add column if not exists contact_capture_mode text not null default 'phone';
alter table public.campaigns
  add column if not exists coupon_requires_contact boolean not null default false;

update public.campaigns
set coupon_requires_contact = true,
    contact_capture_mode = identity_requirement
where identity_requirement in ('email', 'phone');

alter table public.campaigns
  drop constraint if exists campaigns_contact_capture_mode_check;
alter table public.campaigns
  add constraint campaigns_contact_capture_mode_check
  check (contact_capture_mode in ('phone', 'email', 'both'));

alter table public.campaigns
  drop constraint if exists campaigns_contact_identity_combination_check;
alter table public.campaigns
  add constraint campaigns_contact_identity_combination_check
  check (
    identity_requirement = 'none'
    or (
      coupon_requires_contact is true
      and (
        (identity_requirement = 'email' and contact_capture_mode in ('email', 'both'))
        or (identity_requirement = 'phone' and contact_capture_mode in ('phone', 'both'))
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Reserva pendente em campaign_claims
-- ---------------------------------------------------------------------------
alter table public.campaign_claims
  add column if not exists claim_token_hash text;
alter table public.campaign_claims
  add column if not exists contact_capture_mode text;
alter table public.campaign_claims
  add column if not exists coupon_requires_contact boolean;
alter table public.campaign_claims
  add column if not exists identity_requirement text;
alter table public.campaign_claims
  add column if not exists customer_profile_id uuid
    references public.customer_profiles(id) on delete set null;
alter table public.campaign_claims
  add column if not exists reserved_at timestamptz;
alter table public.campaign_claims
  add column if not exists pending_expires_at timestamptz;
alter table public.campaign_claims
  add column if not exists finalized_at timestamptz;

alter table public.campaign_claims
  drop constraint if exists campaign_claims_status_check;
alter table public.campaign_claims
  add constraint campaign_claims_status_check
  check (status in ('pending_contact', 'issued', 'redeemed', 'voided'));

alter table public.campaign_claims
  drop constraint if exists campaign_claims_claim_token_hash_check;
alter table public.campaign_claims
  add constraint campaign_claims_claim_token_hash_check
  check (claim_token_hash is null or claim_token_hash ~ '^[a-f0-9]{64}$');

alter table public.campaign_claims
  drop constraint if exists campaign_claims_contact_snapshot_check;
alter table public.campaign_claims
  add constraint campaign_claims_contact_snapshot_check
  check (
    (contact_capture_mode is null or contact_capture_mode in ('phone', 'email', 'both'))
    and (identity_requirement is null or identity_requirement in ('none', 'email', 'phone'))
  );

alter table public.campaign_claims
  drop constraint if exists campaign_claims_pending_contact_check;
alter table public.campaign_claims
  add constraint campaign_claims_pending_contact_check
  check (
    status <> 'pending_contact'
    or (
      code is null
      and claim_token is null
      and claim_token_hash is not null
      and reserved_at is not null
      and pending_expires_at is not null
      and contact_capture_mode is not null
      and coupon_requires_contact is not null
      and identity_requirement is not null
    )
  );

create unique index if not exists campaign_claims_claim_token_hash_unique_idx
  on public.campaign_claims (claim_token_hash)
  where claim_token_hash is not null;

create index if not exists campaign_claims_pending_expiry_idx
  on public.campaign_claims (campaign_id, pending_expires_at)
  where status = 'pending_contact';

create index if not exists campaign_claims_customer_profile_idx
  on public.campaign_claims (customer_profile_id)
  where customer_profile_id is not null;

-- ---------------------------------------------------------------------------
-- Nome opcional no perfil
-- ---------------------------------------------------------------------------
alter table public.customer_profiles
  alter column name drop not null;
alter table public.customer_profiles
  drop constraint if exists customer_profiles_name_check;
alter table public.customer_profiles
  add constraint customer_profiles_name_check
  check (name is null or char_length(btrim(name)) between 2 and 120);

-- ---------------------------------------------------------------------------
-- Helpers internos (sem EXECUTE para clientes)
-- ---------------------------------------------------------------------------
create or replace function public.expire_pending_coupon_claims(p_campaign_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_count integer;
begin
  update public.campaign_claims
  set status = 'voided',
      finalized_at = now(),
      reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
        || jsonb_build_object('finalization_status', 'expired')
  where campaign_id = p_campaign_id
    and status = 'pending_contact'
    and pending_expires_at is not null
    and pending_expires_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.coupon_reward_payload(p_claim public.campaign_claims)
returns jsonb
language sql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select case
    when p_claim.code is null or p_claim.reward_snapshot is null then null
    else jsonb_build_object(
      'title', p_claim.reward_snapshot->'title',
      'description', p_claim.reward_snapshot->'description',
      'type', p_claim.reward_snapshot->>'type',
      'value', p_claim.reward_snapshot->'value',
      'code_mode', coalesce(p_claim.reward_snapshot->>'code_mode', 'unique'),
      'code', p_claim.code,
      'claim_token', null,
      'instructions', p_claim.reward_snapshot->'instructions',
      'terms', p_claim.reward_snapshot->'terms',
      'expires_at', p_claim.expires_at,
      'issued_at', p_claim.issued_at,
      'completion_message', p_claim.reward_snapshot->'completion_message'
    )
  end;
$$;

create or replace function public.coupon_claim_public_result(
  p_response_id uuid,
  p_rotate_token boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, extensions, pg_temp
as $$
declare
  v_claim public.campaign_claims%rowtype;
  v_token text;
  v_finalization_status text;
begin
  select *
  into v_claim
  from public.campaign_claims
  where response_id = p_response_id
  order by created_at desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object(
      'submitted', true,
      'response_id', p_response_id,
      'completion_message', null,
      'reward', null,
      'reward_status', 'not_applicable',
      'pending_claim', null
    );
  end if;

  if v_claim.status = 'pending_contact'
     and v_claim.pending_expires_at is not null
     and v_claim.pending_expires_at <= now()
  then
    update public.campaign_claims
    set status = 'voided',
        finalized_at = now(),
        reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
          || jsonb_build_object('finalization_status', 'expired')
    where id = v_claim.id
    returning * into v_claim;
  end if;

  if v_claim.status = 'pending_contact' then
    if p_rotate_token then
      -- O hash impede recuperar o token original num retry idempotente;
      -- rotacionar invalida o token anterior e devolve um novo ao mesmo cliente.
      v_token := encode(gen_random_bytes(32), 'hex');
      update public.campaign_claims
      set claim_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex')
      where id = v_claim.id
      returning * into v_claim;
    end if;
    return jsonb_build_object(
      'submitted', true,
      'response_id', p_response_id,
      'completion_message', v_claim.reward_snapshot->>'completion_message',
      'reward', null,
      'reward_status', 'pending_contact',
      'pending_claim', jsonb_build_object(
        'token', v_token,
        'contact_capture_mode', coalesce(v_claim.contact_capture_mode, 'phone'),
        'coupon_requires_contact', coalesce(v_claim.coupon_requires_contact, false),
        'pending_expires_at', v_claim.pending_expires_at,
        'reward_title', v_claim.reward_snapshot->>'title',
        'reward_description', v_claim.reward_snapshot->>'description'
      )
    );
  end if;

  if v_claim.status in ('issued', 'redeemed') then
    return jsonb_build_object(
      'submitted', true,
      'response_id', p_response_id,
      'completion_message', v_claim.reward_snapshot->>'completion_message',
      'reward', public.coupon_reward_payload(v_claim),
      'reward_status', 'issued',
      'pending_claim', null
    );
  end if;

  v_finalization_status := v_claim.reward_snapshot->>'finalization_status';
  return jsonb_build_object(
    'submitted', true,
    'response_id', p_response_id,
    'completion_message', case
      when v_finalization_status = 'already_claimed'
        then 'Sua resposta foi registrada. Este contato já recebeu o cupom desta campanha.'
      when v_finalization_status = 'expired'
        then 'Sua resposta foi registrada. O tempo para liberar este cupom acabou.'
      when v_finalization_status = 'skipped_no_coupon'
        then 'Sua resposta foi registrada. Você optou por não deixar contato para o cupom.'
      else v_claim.reward_snapshot->>'completion_message'
    end,
    'reward', null,
    'reward_status', case
      when v_finalization_status = 'already_claimed' then 'already_claimed'
      else 'not_applicable'
    end,
    'pending_claim', null
  );
end;
$$;

revoke execute on function public.expire_pending_coupon_claims(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function public.coupon_reward_payload(public.campaign_claims)
  from public, anon, authenticated, service_role;
revoke execute on function public.coupon_claim_public_result(uuid, boolean)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Configuração pública sanitizada para a introdução da pesquisa
-- ---------------------------------------------------------------------------
create or replace function public.get_public_survey_reward_config(p_survey_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_campaign record;
  v_reward record;
  v_committed_count integer := 0;
begin
  if p_survey_id is null or not exists (
    select 1 from public.surveys s where s.id = p_survey_id and s.status = 'active'
  ) then
    return jsonb_build_object('reward_available', false);
  end if;

  select c.*
  into v_campaign
  from public.campaigns c
  join public.surveys s on s.id = p_survey_id and s.company_id = c.company_id
  where c.status = 'active'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at > now())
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
    return jsonb_build_object('reward_available', false);
  end if;

  select rw.*
  into v_reward
  from public.campaign_rewards rw
  where rw.campaign_id = v_campaign.id
  limit 1;

  if v_reward.id is null
     or (v_reward.code_mode = 'fixed'
         and nullif(btrim(coalesce(v_reward.fixed_code, '')), '') is null)
  then
    return jsonb_build_object('reward_available', false);
  end if;

  if v_campaign.max_claims_total is not null then
    select count(*)
    into v_committed_count
    from public.campaign_claims cc
    where cc.campaign_id = v_campaign.id
      and (
        cc.status in ('issued', 'redeemed')
        or (
          cc.status = 'pending_contact'
          and (cc.pending_expires_at is null or cc.pending_expires_at > now())
        )
      );
    if v_committed_count >= v_campaign.max_claims_total then
      return jsonb_build_object('reward_available', false);
    end if;
  end if;

  return jsonb_build_object(
    'reward_available', true,
    'contact_capture_mode', coalesce(v_campaign.contact_capture_mode, 'phone'),
    'coupon_requires_contact', coalesce(v_campaign.coupon_requires_contact, false),
    'reward_title', v_reward.title,
    'reward_description', v_reward.description
  );
end;
$$;

revoke execute on function public.get_public_survey_reward_config(uuid) from public;
grant execute on function public.get_public_survey_reward_config(uuid)
  to anon, authenticated;
comment on function public.get_public_survey_reward_config(uuid)
  is 'kognis-coupon-contact-config-v1';

-- ---------------------------------------------------------------------------
-- Função interna validada (012) adaptada para reserva pendente
-- ---------------------------------------------------------------------------
create or replace function public.submit_public_survey_response_unrate_limited(
  p_survey_id uuid,
  p_answers jsonb,
  p_submission_key text,
  p_device_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_survey record;
  v_submission_key text;
  v_device_hash text;
  v_response_id uuid;
  v_existing_claim record;
  v_campaign record;
  v_reward record;
  v_now timestamptz := now();
  v_active_claims_count integer := 0;
  v_question_id uuid;
  v_raw_identity text;
  v_normalized_identity text;
  v_identity_hash text;
  v_identity_valid boolean := true;
  v_already_claimed boolean := false;
  v_code text;
  v_claim_token text;
  v_expires_at timestamptz;
  v_reward_snapshot jsonb;
  v_reward_payload jsonb := null;
  v_completion_message text := null;
  v_attempt integer;
  v_claim_inserted boolean := false;
  v_answer record;
  v_question record;
  v_reward_status text := 'not_applicable';
  v_pending_claim jsonb := null;
  v_pending_expires_at timestamptz;
  v_claim_id uuid;
  v_input_text text;
  v_answer_number numeric;
begin
  -- 1. Validate the public payload and bind it to the active survey.
  if p_survey_id is null then
    raise exception 'Survey is required' using errcode = '22023';
  end if;

  v_submission_key := nullif(btrim(p_submission_key), '');
  if v_submission_key is null then
    raise exception 'Submission key is required' using errcode = '22023';
  end if;
  if char_length(v_submission_key) > 128 then
    raise exception 'Submission key is too long' using errcode = '22023';
  end if;
  if v_submission_key !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'Submission key format is invalid' using errcode = '22023';
  end if;

  v_device_hash := nullif(btrim(p_device_hash), '');
  if v_device_hash is not null and octet_length(v_device_hash) > 256 then
    raise exception 'Device hash is too long' using errcode = '22023';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Answers payload must be a JSON object' using errcode = '22023';
  end if;
  if octet_length(p_answers::text) > 1048576 then
    raise exception 'Submission payload exceeds 1 MiB' using errcode = '22023';
  end if;

  select id, company_id, status
  into v_survey
  from public.surveys
  where id = p_survey_id
    and status = 'active'
  for share;

  if not found then
    raise exception 'Survey is not active or does not exist' using errcode = 'P0001';
  end if;

  if p_answers ? 'mode' then
    if jsonb_typeof(p_answers->'mode') is distinct from 'string'
       or p_answers->>'mode' <> 'dynamic'
       or jsonb_typeof(p_answers->'answers') is distinct from 'object'
       or (SELECT count(*) FROM jsonb_object_keys(p_answers)) <> 2
       or p_answers - array['mode', 'answers'] <> '{}'::jsonb
    then
      raise exception 'Dynamic answers payload is invalid' using errcode = '22023';
    end if;

    if (SELECT count(*) FROM jsonb_object_keys(p_answers->'answers')) = 0 then
      raise exception 'Dynamic answers must contain at least one answer' using errcode = '22023';
    end if;
    if (SELECT count(*) FROM jsonb_object_keys(p_answers->'answers')) > 100 then
      raise exception 'Dynamic submission exceeds the 100-answer limit' using errcode = '22023';
    end if;

    for v_answer in
      select key, value
      from jsonb_each(p_answers->'answers')
    loop
      select q.id, q.type, q.required, q.options
      into v_question
      from public.survey_questions q
      where q.id::text = v_answer.key
        and q.survey_id = p_survey_id;

      if not found then
        raise exception 'Unknown or mismatched question id' using errcode = '22023';
      end if;
      if jsonb_typeof(v_answer.value) = 'null' then
        raise exception 'Answer value is empty or null' using errcode = '22023';
      end if;
      if jsonb_typeof(v_answer.value) is distinct from 'string'
         and jsonb_typeof(v_answer.value) is distinct from 'number'
      then
        raise exception 'Answer value is invalid for question type' using errcode = '22023';
      end if;

      v_input_text := v_answer.value #>> '{}';
      if jsonb_typeof(v_answer.value) = 'string' and btrim(v_input_text) = '' then
        raise exception 'Answer value is empty or null' using errcode = '22023';
      end if;

      case v_question.type
        when 'short_text' then
          if jsonb_typeof(v_answer.value) is distinct from 'string' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          if char_length(v_input_text) > 500 then
            raise exception 'Answer exceeds the maximum length for question type' using errcode = '22023';
          end if;
        when 'long_text' then
          if jsonb_typeof(v_answer.value) is distinct from 'string' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          if char_length(v_input_text) > 10000 then
            raise exception 'Answer exceeds the maximum length for question type' using errcode = '22023';
          end if;
        when 'full_name' then
          if jsonb_typeof(v_answer.value) is distinct from 'string' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          if char_length(v_input_text) > 200 then
            raise exception 'Answer exceeds the maximum length for question type' using errcode = '22023';
          end if;
        when 'single_choice' then
          if jsonb_typeof(v_answer.value) is distinct from 'string' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          if char_length(v_input_text) > 500 then
            raise exception 'Answer exceeds the maximum length for question type' using errcode = '22023';
          end if;
          if not exists (
            select 1
            from jsonb_array_elements(v_question.options) as configured_option(value)
            where jsonb_typeof(configured_option.value) = 'string'
              and configured_option.value #>> '{}' = v_input_text
          ) then
            raise exception 'Selected option is not valid for question' using errcode = '22023';
          end if;
        when 'rating' then
          if jsonb_typeof(v_answer.value) is distinct from 'number' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          v_answer_number := v_input_text::numeric;
          if v_answer_number <> trunc(v_answer_number)
             or v_answer_number < 1 or v_answer_number > 5
          then
            raise exception 'Rating is outside the allowed range' using errcode = '22023';
          end if;
        when 'rating_10' then
          if jsonb_typeof(v_answer.value) is distinct from 'number' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          v_answer_number := v_input_text::numeric;
          if v_answer_number <> trunc(v_answer_number)
             or v_answer_number < 0 or v_answer_number > 10
          then
            raise exception 'Rating is outside the allowed range' using errcode = '22023';
          end if;
        when 'number' then
          if jsonb_typeof(v_answer.value) is distinct from 'number' then
            raise exception 'Answer value is invalid for question type' using errcode = '22023';
          end if;
          v_answer_number := v_input_text::numeric;
          if abs(v_answer_number) > 1.7976931348623157e308::numeric then
            raise exception 'Number answer is outside the supported range' using errcode = '22023';
          end if;
        when 'email' then
          if jsonb_typeof(v_answer.value) is distinct from 'string'
             or char_length(v_input_text) > 254
             or v_input_text !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
          then
            raise exception 'Email answer is invalid' using errcode = '22023';
          end if;
        when 'phone' then
          if jsonb_typeof(v_answer.value) is distinct from 'string'
             or v_input_text !~ '^[0-9]{10,11}$'
          then
            raise exception 'Phone answer is invalid' using errcode = '22023';
          end if;
        else
          raise exception 'Unsupported question type' using errcode = '22023';
      end case;
    end loop;

    if exists (
      select 1
      from public.survey_questions q
      where q.survey_id = p_survey_id
        and q.required is true
        and not (p_answers->'answers' ? q.id::text)
    ) then
      raise exception 'Required question is unanswered' using errcode = '22023';
    end if;
  else
    if p_answers - array['name', 'email', 'rating', 'comment'] <> '{}'::jsonb
       or not (p_answers ? 'name')
       or not (p_answers ? 'rating')
    then
      raise exception 'Legacy payload contains unsupported fields' using errcode = '22023';
    end if;
    if jsonb_typeof(p_answers->'name') is distinct from 'string'
       or btrim(p_answers->>'name') = ''
       or char_length(p_answers->>'name') > 200
    then
      raise exception 'Legacy name is invalid' using errcode = '22023';
    end if;
    if jsonb_typeof(p_answers->'rating') is distinct from 'number' then
      raise exception 'Legacy rating is invalid' using errcode = '22023';
    end if;
    v_answer_number := (p_answers->>'rating')::numeric;
    if v_answer_number <> trunc(v_answer_number)
       or v_answer_number < 1 or v_answer_number > 5
    then
      raise exception 'Legacy rating is invalid' using errcode = '22023';
    end if;

    if p_answers ? 'email' and jsonb_typeof(p_answers->'email') is distinct from 'null' then
      if jsonb_typeof(p_answers->'email') is distinct from 'string' then
        raise exception 'Legacy email is invalid' using errcode = '22023';
      end if;
      v_input_text := p_answers->>'email';
      if btrim(v_input_text) <> ''
         and (char_length(v_input_text) > 254 or v_input_text !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')
      then
        raise exception 'Legacy email is invalid' using errcode = '22023';
      end if;
    end if;

    if p_answers ? 'comment' and jsonb_typeof(p_answers->'comment') is distinct from 'null' then
      if jsonb_typeof(p_answers->'comment') is distinct from 'string'
         or char_length(p_answers->>'comment') > 10000
      then
        raise exception 'Legacy comment is invalid' using errcode = '22023';
      end if;
    end if;
  end if;

  -- Keep optional device-hash behavior while bounding stored input.
  -- 2. Verificar idempotência por submission_key
  if v_submission_key is not null then
    select r.id
    into v_response_id
    from public.responses r
    where r.submission_key = v_submission_key
      and r.survey_id = p_survey_id
    limit 1;

    if v_response_id is not null then
        return public.coupon_claim_public_result(v_response_id, true);
      end if;
  end if;

  -- 3. Inserir resposta (com tratamento de corrida idempotente em submission_key)
  begin
    insert into public.responses (survey_id, answers, submission_key)
    values (p_survey_id, p_answers, v_submission_key)
    returning id into v_response_id;
  exception
    when unique_violation then
      if v_submission_key is not null then
        select r.id
        into v_response_id
        from public.responses r
        where r.submission_key = v_submission_key
          and r.survey_id = p_survey_id
        limit 1;

        if v_response_id is not null then
        return public.coupon_claim_public_result(v_response_id, true);
      end if;
      end if;
      raise;
  end;

  -- ============================================================
  -- REGRA CRÍTICA: Bloco protegido de campanha e recompensa.
  -- Qualquer falha aqui faz rollback APENAS da subtransação do claim,
  -- preservando integralmente o registro já gravado em public.responses.
  -- ============================================================
  begin
    -- 4 & 5. Resolver campanha ativa (priorizando campaign_surveys e mantendo
    --        compatibilidade com campaigns.survey_id) e adquirir LOCK FOR UPDATE
    select c.*
    into v_campaign
    from public.campaigns c
    where c.company_id = v_survey.company_id
      and c.status = 'active'
      and (
        exists (
          select 1
          from public.campaign_surveys cs
          where cs.campaign_id = c.id
            and cs.survey_id = p_survey_id
        )
        or c.survey_id = p_survey_id
      )
    order by
      case
        when exists (
          select 1
          from public.campaign_surveys cs
          where cs.campaign_id = c.id
            and cs.survey_id = p_survey_id
        ) then 0
        else 1
      end,
      c.created_at desc
    limit 1
    for update of c;

    if v_campaign.id is not null then
      perform public.expire_pending_coupon_claims(v_campaign.id);
    end if;

    -- 6. Verificar existência e janela temporal (starts_at / ends_at).
    -- A resposta já está salva. Aqui criamos somente uma reserva pendente:
    -- nenhum código é gerado ou devolvido antes da finalização com token.
    if v_campaign.id is not null
       and (v_campaign.starts_at is null or v_campaign.starts_at <= v_now)
       and (v_campaign.ends_at is null or v_campaign.ends_at > v_now)
    then
      select rw.*
      into v_reward
      from public.campaign_rewards rw
      where rw.campaign_id = v_campaign.id
      limit 1;

      if v_reward.id is not null then
        -- Estoque comprometido = emitidos/resgatados + reservas pendentes
        -- ainda válidas. O lock da campanha serializa esta decisão.
        select count(*)
        into v_active_claims_count
        from public.campaign_claims cc
        where cc.campaign_id = v_campaign.id
          and (
            cc.status in ('issued', 'redeemed')
            or (
              cc.status = 'pending_contact'
              and (cc.pending_expires_at is null or cc.pending_expires_at > v_now)
            )
          );

        if v_campaign.max_claims_total is not null
           and v_active_claims_count >= v_campaign.max_claims_total
        then
          v_reward_status := 'out_of_stock';
          v_completion_message :=
            'Obrigado! Sua resposta foi registrada. Os cupons desta campanha já acabaram, mas sua opinião chegou para a equipe.';
        elsif v_reward.code_mode = 'fixed'
              and nullif(btrim(coalesce(v_reward.fixed_code, '')), '') is null
        then
          v_reward_status := 'not_applicable';
        else
          v_claim_token := encode(gen_random_bytes(32), 'hex');
          v_pending_expires_at := v_now + interval '30 minutes';
          v_reward_snapshot := jsonb_build_object(
            'reward_id', v_reward.id,
            'type', v_reward.type,
            'title', v_reward.title,
            'description', v_reward.description,
            'value', v_reward.value,
            'code_mode', v_reward.code_mode,
            'fixed_code', nullif(btrim(coalesce(v_reward.fixed_code, '')), ''),
            'instructions', v_reward.instructions,
            'terms', v_reward.terms,
            'campaign_name', v_campaign.name,
            'completion_message', v_campaign.completion_message,
            'claim_validity_days', v_campaign.claim_validity_days,
            'contact_capture_mode', coalesce(v_campaign.contact_capture_mode, 'phone'),
            'coupon_requires_contact', coalesce(v_campaign.coupon_requires_contact, false),
            'identity_requirement', coalesce(v_campaign.identity_requirement, 'none')
          );

          insert into public.campaign_claims (
            company_id,
            campaign_id,
            reward_id,
            survey_id,
            response_id,
            code,
            claim_token,
            claim_token_hash,
            contact_capture_mode,
            coupon_requires_contact,
            identity_requirement,
            reserved_at,
            pending_expires_at,
            status,
            issued_at,
            expires_at,
            identity_hash,
            device_hash,
            reward_snapshot,
            submission_key
          )
          values (
            v_campaign.company_id,
            v_campaign.id,
            v_reward.id,
            p_survey_id,
            v_response_id,
            null,
            null,
            encode(sha256(convert_to(v_claim_token, 'UTF8')), 'hex'),
            coalesce(v_campaign.contact_capture_mode, 'phone'),
            coalesce(v_campaign.coupon_requires_contact, false),
            coalesce(v_campaign.identity_requirement, 'none'),
            v_now,
            v_pending_expires_at,
            'pending_contact',
            v_now,
            null,
            null,
            v_device_hash,
            v_reward_snapshot,
            v_submission_key
          )
          returning id into v_claim_id;

          v_reward_status := 'pending_contact';
          v_completion_message := v_campaign.completion_message;
          v_pending_claim := jsonb_build_object(
            'token', v_claim_token,
            'contact_capture_mode', coalesce(v_campaign.contact_capture_mode, 'phone'),
            'coupon_requires_contact', coalesce(v_campaign.coupon_requires_contact, false),
            'pending_expires_at', v_pending_expires_at,
            'reward_title', v_reward.title,
            'reward_description', v_reward.description
          );
        end if;
      end if;
    end if;
  exception
    when others then
      -- Preserva a resposta gravada em public.responses e oculta qualquer erro interno de campanha.
      v_reward_payload := null;
      v_pending_claim := null;
      v_reward_status := 'skipped_error';
      v_completion_message := null;
  end;

  -- 15. Retornar somente dados públicos necessários
  return jsonb_build_object(
    'submitted', true,
    'response_id', v_response_id,
    'completion_message', v_completion_message,
    'reward', v_reward_payload,
    'reward_status', v_reward_status,
    'pending_claim', v_pending_claim
  );
end;
$$;
revoke execute on function public.submit_public_survey_response_unrate_limited(uuid, jsonb, text, text)
  from public, anon, authenticated, service_role;
comment on function public.submit_public_survey_response_unrate_limited(uuid, jsonb, text, text)
  is 'kognis-validated-submission-v2-pending-coupon';

-- ---------------------------------------------------------------------------
-- Finalização da reserva (contato ou skip), idempotente por token
-- ---------------------------------------------------------------------------
create or replace function public.finalize_coupon_claim(
  p_claim_token text,
  p_action text,
  p_name text default null,
  p_whatsapp text default null,
  p_email text default null,
  p_offers_consent boolean default false,
  p_consent_text_version text default 'coupon-contact-v1'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_token text := nullif(btrim(coalesce(p_claim_token, '')), '');
  v_token_hash text;
  v_campaign_id uuid;
  v_campaign public.campaigns%rowtype;
  v_claim public.campaign_claims%rowtype;
  v_now timestamptz := now();
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone_digits text;
  v_whatsapp text;
  v_email text;
  v_identity_hash text;
  v_profile_by_phone public.customer_profiles%rowtype;
  v_profile_by_email public.customer_profiles%rowtype;
  v_profile public.customer_profiles%rowtype;
  v_should_issue boolean := false;
  v_code text;
  v_expires_at timestamptz;
  v_validity_days integer;
  v_attempt integer;
  v_finalization_status text;
begin
  if v_token is null or p_action not in ('contact', 'skip') then
    return jsonb_build_object('status', 'invalid_token', 'reward', null);
  end if;

  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');

  select campaign_id into v_campaign_id
  from public.campaign_claims
  where claim_token_hash = v_token_hash
  limit 1;

  if v_campaign_id is null then
    return jsonb_build_object('status', 'invalid_token', 'reward', null);
  end if;

  -- Ordem de locks consistente com a submissão: campanha -> claim -> perfil.
  select * into v_campaign
  from public.campaigns
  where id = v_campaign_id
  for update;

  perform public.expire_pending_coupon_claims(v_campaign_id);

  select * into v_claim
  from public.campaign_claims
  where claim_token_hash = v_token_hash
  for update;

  if not found then
    return jsonb_build_object('status', 'invalid_token', 'reward', null);
  end if;

  if v_claim.status in ('issued', 'redeemed') then
    return jsonb_build_object(
      'status', 'issued',
      'response_id', v_claim.response_id,
      'completion_message', v_claim.reward_snapshot->>'completion_message',
      'reward', public.coupon_reward_payload(v_claim)
    );
  end if;

  if v_claim.status = 'voided' then
    v_finalization_status := v_claim.reward_snapshot->>'finalization_status';
    return jsonb_build_object(
      'status', case
        when v_finalization_status in ('skipped_no_coupon', 'expired', 'already_claimed')
          then v_finalization_status
        else 'invalid_token'
      end,
      'response_id', v_claim.response_id,
      'completion_message', v_claim.reward_snapshot->>'completion_message',
      'reward', null
    );
  end if;

  if v_claim.pending_expires_at is not null and v_claim.pending_expires_at <= v_now then
    update public.campaign_claims
    set status = 'voided',
        finalized_at = v_now,
        reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
          || jsonb_build_object('finalization_status', 'expired')
    where id = v_claim.id;
    return jsonb_build_object(
      'status', 'expired',
      'response_id', v_claim.response_id,
      'reward', null
    );
  end if;

  if p_action = 'skip' then
    if coalesce(v_claim.coupon_requires_contact, false) then
      update public.campaign_claims
      set status = 'voided',
          finalized_at = v_now,
          reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
            || jsonb_build_object('finalization_status', 'skipped_no_coupon')
      where id = v_claim.id;
      return jsonb_build_object(
        'status', 'skipped_no_coupon',
        'response_id', v_claim.response_id,
        'reward', null
      );
    end if;
    v_should_issue := true;
  else
    -- Valida somente os campos da fotografia do modo. Campo não configurado
    -- enviado por um cliente adulterado é ignorado, nunca armazenado.
    if v_name is not null and char_length(v_name) not between 2 and 120 then
      return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
    end if;
    if char_length(coalesce(p_consent_text_version, '')) not between 1 and 500 then
      return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
    end if;

    if coalesce(v_claim.contact_capture_mode, 'phone') in ('phone', 'both') then
      v_phone_digits := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
      if left(v_phone_digits, 2) = '00' then
        v_phone_digits := substr(v_phone_digits, 3);
      end if;
      if char_length(v_phone_digits) in (10, 11) and left(v_phone_digits, 2) <> '55' then
        v_phone_digits := '55' || v_phone_digits;
      end if;
      if v_phone_digits !~ '^55[0-9]{10,11}$' then
        return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
      end if;
      v_whatsapp := v_phone_digits;
    end if;

    if coalesce(v_claim.contact_capture_mode, 'phone') in ('email', 'both') then
      v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
      if v_email is null
         or char_length(v_email) > 254
         or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      then
        return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
      end if;
    end if;

    if coalesce(v_claim.identity_requirement, 'none') = 'email' then
      if v_email is null then
        return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
      end if;
      v_identity_hash := encode(sha256(convert_to(v_email, 'UTF8')), 'hex');
    elsif coalesce(v_claim.identity_requirement, 'none') = 'phone' then
      if v_whatsapp is null then
        return jsonb_build_object('status', 'invalid_contact', 'response_id', v_claim.response_id, 'reward', null);
      end if;
      -- Compatível com claims antigos: hash dos 10/11 dígitos locais, sem 55.
      v_identity_hash := encode(sha256(convert_to(substr(v_whatsapp, 3), 'UTF8')), 'hex');
    end if;

    if v_identity_hash is not null and exists (
      select 1
      from public.campaign_claims cc
      where cc.campaign_id = v_claim.campaign_id
        and cc.id <> v_claim.id
        and cc.identity_hash = v_identity_hash
        and cc.status in ('issued', 'redeemed')
    ) then
      update public.campaign_claims
      set status = 'voided',
          finalized_at = v_now,
          reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
            || jsonb_build_object('finalization_status', 'already_claimed')
      where id = v_claim.id;
      return jsonb_build_object(
        'status', 'already_claimed',
        'response_id', v_claim.response_id,
        'reward', null
      );
    end if;

    perform pg_advisory_xact_lock(
      hashtextextended('kognis-customer-profile:' || v_claim.company_id::text, 0)
    );

    if v_whatsapp is not null then
      select * into v_profile_by_phone
      from public.customer_profiles
      where company_id = v_claim.company_id
        and whatsapp_normalized = v_whatsapp
      limit 1
      for update;
    end if;
    if v_email is not null then
      select * into v_profile_by_email
      from public.customer_profiles
      where company_id = v_claim.company_id
        and email_normalized = v_email
      limit 1
      for update;
    end if;

    if v_profile_by_phone.id is not null
       and v_profile_by_email.id is not null
       and v_profile_by_phone.id <> v_profile_by_email.id
    then
      return jsonb_build_object(
        'status', 'contact_conflict',
        'response_id', v_claim.response_id,
        'reward', null
      );
    end if;

    v_profile := coalesce(v_profile_by_phone, v_profile_by_email);

    if v_profile.id is not null
       and (
         (v_whatsapp is not null
          and v_profile.whatsapp_normalized is not null
          and v_profile.whatsapp_normalized <> v_whatsapp)
         or
         (v_email is not null
          and v_profile.email_normalized is not null
          and v_profile.email_normalized <> v_email)
       )
    then
      return jsonb_build_object(
        'status', 'contact_conflict',
        'response_id', v_claim.response_id,
        'reward', null
      );
    end if;

    if v_profile.id is null then
      insert into public.customer_profiles (
        company_id, name, whatsapp_normalized, email_normalized, source, first_survey_id
      ) values (
        v_claim.company_id, v_name, v_whatsapp, v_email,
        'coupon_contact_popup', v_claim.survey_id
      )
      returning * into v_profile;
    else
      update public.customer_profiles
      set name = coalesce(v_name, name),
          whatsapp_normalized = coalesce(whatsapp_normalized, v_whatsapp),
          email_normalized = coalesce(email_normalized, v_email),
          -- Só autorização explícita de ofertas reativa quem optou por sair.
          opt_out_at = case when coalesce(p_offers_consent, false) then null else opt_out_at end
      where id = v_profile.id
      returning * into v_profile;
    end if;

    if v_claim.response_id is not null then
      insert into public.customer_profile_responses (profile_id, response_id, company_id)
      values (v_profile.id, v_claim.response_id, v_claim.company_id)
      on conflict (response_id) do nothing;
    end if;

    insert into public.customer_profile_consents (
      profile_id, company_id, purpose, granted, consent_text, source
    ) values (
      v_profile.id, v_claim.company_id, 'coupon', true,
      p_consent_text_version, 'coupon_contact_popup'
    );

    if coalesce(p_offers_consent, false) then
      insert into public.customer_profile_consents (
        profile_id, company_id, purpose, granted, consent_text, source
      ) values (
        v_profile.id, v_claim.company_id, 'offers', true,
        p_consent_text_version, 'coupon_contact_popup'
      );
    end if;

    update public.campaign_claims
    set customer_profile_id = v_profile.id,
        identity_hash = v_identity_hash
    where id = v_claim.id
    returning * into v_claim;

    v_should_issue := true;
  end if;

  if not v_should_issue then
    return jsonb_build_object('status', 'invalid_token', 'response_id', v_claim.response_id, 'reward', null);
  end if;

  v_validity_days := nullif(v_claim.reward_snapshot->>'claim_validity_days', '')::integer;
  if v_validity_days is not null and v_validity_days > 0 then
    v_expires_at := v_now + make_interval(days => v_validity_days);
  else
    v_expires_at := null;
  end if;

  if coalesce(v_claim.reward_snapshot->>'code_mode', 'unique') = 'fixed' then
    v_code := nullif(btrim(coalesce(v_claim.reward_snapshot->>'fixed_code', '')), '');
    if v_code is null then
      return jsonb_build_object('status', 'invalid_token', 'response_id', v_claim.response_id, 'reward', null);
    end if;
    update public.campaign_claims
    set status = 'issued',
        code = v_code,
        claim_token = null,
        issued_at = v_now,
        finalized_at = v_now,
        expires_at = v_expires_at,
        reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
          || jsonb_build_object('finalization_status', 'issued')
    where id = v_claim.id
    returning * into v_claim;
  else
    for v_attempt in 1..10 loop
      v_code := public.generate_unique_campaign_code();
      begin
        update public.campaign_claims
        set status = 'issued',
            code = v_code,
            claim_token = null,
            issued_at = v_now,
            finalized_at = v_now,
            expires_at = v_expires_at,
            reward_snapshot = coalesce(reward_snapshot, '{}'::jsonb)
              || jsonb_build_object('finalization_status', 'issued')
        where id = v_claim.id
        returning * into v_claim;
        exit;
      exception
        when unique_violation then
          if v_attempt = 10 then
            raise;
          end if;
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'status', 'issued',
    'response_id', v_claim.response_id,
    'completion_message', v_claim.reward_snapshot->>'completion_message',
    'reward', public.coupon_reward_payload(v_claim)
  );
end;
$$;

revoke execute on function public.finalize_coupon_claim(text, text, text, text, text, boolean, text)
  from public;
grant execute on function public.finalize_coupon_claim(text, text, text, text, text, boolean, text)
  to anon, authenticated;
comment on function public.finalize_coupon_claim(text, text, text, text, text, boolean, text)
  is 'kognis-coupon-contact-finalize-v1';

-- ---------------------------------------------------------------------------
-- register_customer_profile: nome opcional, conflito explícito e opt-out
-- preservado quando só o cupom é autorizado.
-- ---------------------------------------------------------------------------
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
  v_profile_by_phone public.customer_profiles%rowtype;
  v_profile_by_email public.customer_profiles%rowtype;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone_digits text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_whatsapp text;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_purpose text;
  v_reactivate boolean;
begin
  if left(v_phone_digits, 2) = '00' then
    v_phone_digits := substr(v_phone_digits, 3);
  end if;
  if char_length(v_phone_digits) in (10, 11) and left(v_phone_digits, 2) <> '55' then
    v_phone_digits := '55' || v_phone_digits;
  end if;
  v_whatsapp := nullif(v_phone_digits, '');

  if (v_name is not null and char_length(v_name) not between 2 and 120)
     or (v_whatsapp is null and v_email is null)
     or (v_whatsapp is not null and v_whatsapp !~ '^55[0-9]{10,11}$')
     or (v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
     or jsonb_typeof(coalesce(p_consents, '{}'::jsonb)) <> 'object'
     or not (coalesce((p_consents->>'coupon')::boolean, false)
          or coalesce((p_consents->>'surveys')::boolean, false)
          or coalesce((p_consents->>'offers')::boolean, false))
     or char_length(coalesce(p_consent_text, '')) not between 1 and 500
     or coalesce(p_source, '') <> 'survey_completion'
  then
    raise exception 'Invalid customer profile' using errcode = '22023';
  end if;

  select s.company_id into v_company_id
  from public.surveys s
  join public.responses r on r.survey_id = s.id
  where s.id = p_survey_id
    and s.status = 'active'
    and r.id = p_response_id
    and r.created_at >= now() - interval '24 hours';
  if v_company_id is null then
    raise exception 'Response not eligible for customer profile' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('kognis-customer-profile:' || v_company_id::text, 0)
  );

  if v_whatsapp is not null then
    select * into v_profile_by_phone
    from public.customer_profiles
    where company_id = v_company_id and whatsapp_normalized = v_whatsapp
    limit 1 for update;
  end if;
  if v_email is not null then
    select * into v_profile_by_email
    from public.customer_profiles
    where company_id = v_company_id and email_normalized = v_email
    limit 1 for update;
  end if;

  if v_profile_by_phone.id is not null
     and v_profile_by_email.id is not null
     and v_profile_by_phone.id <> v_profile_by_email.id
  then
    raise exception 'Customer profile contact conflict' using errcode = '22023';
  end if;

  v_profile := coalesce(v_profile_by_phone, v_profile_by_email);
  v_reactivate := coalesce((p_consents->>'surveys')::boolean, false)
    or coalesce((p_consents->>'offers')::boolean, false);

  if v_profile.id is null then
    insert into public.customer_profiles (
      company_id, name, whatsapp_normalized, email_normalized, source, first_survey_id
    ) values (
      v_company_id, v_name, v_whatsapp, v_email, p_source, p_survey_id
    )
    returning * into v_profile;
  else
    if (v_whatsapp is not null
        and v_profile.whatsapp_normalized is not null
        and v_profile.whatsapp_normalized <> v_whatsapp)
       or (v_email is not null
        and v_profile.email_normalized is not null
        and v_profile.email_normalized <> v_email)
    then
      raise exception 'Customer profile contact conflict' using errcode = '22023';
    end if;

    update public.customer_profiles
    set name = coalesce(v_name, name),
        whatsapp_normalized = coalesce(whatsapp_normalized, v_whatsapp),
        email_normalized = coalesce(email_normalized, v_email),
        opt_out_at = case when v_reactivate then null else opt_out_at end
    where id = v_profile.id
    returning * into v_profile;
  end if;

  insert into public.customer_profile_responses (profile_id, response_id, company_id)
  values (v_profile.id, p_response_id, v_company_id)
  on conflict (response_id) do nothing;

  -- O convite legado mostra as três caixas explicitamente; gravar os três
  -- valores preserva a escolha feita nessa tela. O pop-up do cupom usa
  -- finalize_coupon_claim e nunca grava offers=false por omissão.
  foreach v_purpose in array array['coupon', 'surveys', 'offers'] loop
    insert into public.customer_profile_consents (
      profile_id, company_id, purpose, granted, consent_text, source
    ) values (
      v_profile.id, v_company_id, v_purpose,
      coalesce((p_consents->>v_purpose)::boolean, false),
      p_consent_text, p_source
    );
  end loop;

  return jsonb_build_object('profile_id', v_profile.id, 'registered', true);
end;
$$;

revoke execute on function public.register_customer_profile(uuid, uuid, text, text, text, jsonb, text, text)
  from public;
grant execute on function public.register_customer_profile(uuid, uuid, text, text, text, jsonb, text, text)
  to anon, authenticated;
comment on function public.register_customer_profile(uuid, uuid, text, text, text, jsonb, text, text)
  is 'kognis-customer-profile-v2-optional-name';

-- ---------------------------------------------------------------------------
-- 017: preservar pending/already/out_of_stock e contar reservas no limite
-- ---------------------------------------------------------------------------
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
  v_committed_count integer;
begin
  if p_result is null
     or coalesce((p_result->>'submitted')::boolean, false) is not true
  then
    return p_result;
  end if;

  if p_result->>'reward_status' in (
    'pending_contact', 'already_claimed', 'out_of_stock', 'not_applicable', 'skipped_error'
  ) then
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

  select count(*) into v_committed_count
  from public.campaign_claims cc
  where cc.campaign_id = v_campaign.id
    and (
      cc.status in ('issued', 'redeemed')
      or (
        cc.status = 'pending_contact'
        and (cc.pending_expires_at is null or cc.pending_expires_at > now())
      )
    );

  if v_committed_count >= v_campaign.max_claims_total then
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

create or replace function public.guard_campaign_coupon_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_committed_count integer;
begin
  if new.max_claims_total is not null then
    select count(*) into v_committed_count
    from public.campaign_claims cc
    where cc.campaign_id = new.id
      and (
        cc.status in ('issued', 'redeemed')
        or (
          cc.status = 'pending_contact'
          and (cc.pending_expires_at is null or cc.pending_expires_at > now())
        )
      );

    if new.max_claims_total < v_committed_count then
      raise exception 'Coupon limit cannot be below issued or reserved claims'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_campaign_coupon_limit()
  from public, anon, authenticated, service_role;

commit;

-- ---------------------------------------------------------------------------
-- PRÉ-CHECKS (somente leitura; guardar resultado antes de aplicar)
-- ---------------------------------------------------------------------------
-- 1) Baseline das funções que serão substituídas:
-- select proname, pg_get_function_identity_arguments(oid), obj_description(oid, 'pg_proc')
-- from pg_proc where pronamespace = 'public'::regnamespace
--   and proname in ('submit_public_survey_response',
--                   'submit_public_survey_response_unrate_limited',
--                   'register_customer_profile', 'enrich_coupon_limit_result');
-- 2) Campanhas com identidade que serão migradas para exigir contato:
-- select identity_requirement, count(*) from public.campaigns
-- where identity_requirement <> 'none' group by 1;
-- 3) Claims por status e duplicidades que impediriam índices:
-- select status, count(*) from public.campaign_claims group by 1;
-- 4) Backup/PITR: confirmar no painel do Supabase antes da janela.
--
-- PÓS-CHECKS (somente leitura):
-- - colunas/defaults de campaigns e campaign_claims;
-- - anon/authenticated executam get_public_survey_reward_config,
--   submit_public_survey_response e finalize_coupon_claim;
-- - anon/authenticated NÃO executam helpers nem a função interna;
-- - anon não lê campaign_claims/customer_profiles diretamente;
-- - smoke em HML com campanha de teste aprovada: liberar sem cadastro,
--   exigir contato, skip, retry idempotente e expiração.
--
-- ROLLBACK (separadamente revisado; não executar automaticamente):
-- Restaurar submit_public_survey_response_unrate_limited da 012,
-- register_customer_profile da 018 e enrich/guard da 017; anular reservas
-- pending_contact; só depois remover colunas/constraints/índices novos e
-- restaurar name NOT NULL após tratar perfis sem nome. Não apagar perfis,
-- consentimentos ou cupons emitidos criados pelo novo fluxo.
