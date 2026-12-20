-- Vínculo lead do piloto -> conta criada a partir da landing.
-- Depois de responder o formulário, a tela de sucesso leva o cliente para
-- "Criar minha conta"; ao concluir o cadastro, o app chama
-- link_pilot_lead_to_account(lead_id) e o lead avança para 'onboarding'.
--
-- Versionada com o PR dos ajustes da landing; NÃO aplicada por merge/deploy.
-- Aplicar somente após revisão/aprovação separada e pré-checks, como nas
-- 016-019. Sem ela, o formulário e o cadastro funcionam normalmente e o
-- endpoint /api/pilot-leads/link responde pending (degradação honesta).
--
-- Segurança: a tabela continua sem leitura para anon/authenticated. A RPC
-- exige sessão (auth.uid()), só avança leads em 'novo'/'contatado' (ou já
-- vinculados ao mesmo usuário, idempotente) e nunca devolve dado do lead.
-- O lead_id é um UUID entregue só a quem enviou o formulário.
--
-- Rollback (manual, só se necessário):
--   drop function if exists public.link_pilot_lead_to_account(uuid);
--   alter table public.pilot_leads drop column if exists linked_user_id;
--   alter table public.pilot_leads drop column if exists linked_at;
begin;

alter table public.pilot_leads
  add column if not exists linked_user_id uuid;
alter table public.pilot_leads
  add column if not exists linked_at timestamptz;

create or replace function public.link_pilot_lead_to_account(p_lead_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_updated int;
begin
  if v_user is null or p_lead_id is null then
    return false;
  end if;

  update public.pilot_leads
     set status = case when status in ('novo', 'contatado')
                       then 'onboarding' else status end,
         linked_user_id = v_user,
         linked_at = coalesce(linked_at, now())
   where id = p_lead_id
     and (linked_user_id is null or linked_user_id = v_user);

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

comment on function public.link_pilot_lead_to_account(uuid)
  is 'kognis-pilot-lead-link-v1';

revoke all on function public.link_pilot_lead_to_account(uuid) from public, anon;
grant execute on function public.link_pilot_lead_to_account(uuid) to authenticated;

commit;
