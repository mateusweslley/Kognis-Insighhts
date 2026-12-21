-- Alertas de nota baixa / recuperação: status persistido por resposta.
-- O alerta em si é derivado da resposta (nota 1-2); esta tabela guarda
-- só o tratamento (status, quem tratou, quando).
-- Versionada em PR; NÃO aplicada por merge/deploy. Aplicar somente após
-- revisão/aprovação separada e pré-checks, como nas 016-022.
-- Rollback: drop table public.response_alerts;
begin;

create table if not exists public.response_alerts (
  response_id uuid primary key references public.responses(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  status text not null default 'novo'
    check (status in ('novo','em_contato','recuperado','nao_recuperado','ignorado')),
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.response_alerts enable row level security;

create policy response_alerts_company_select on public.response_alerts
  for select to authenticated
  using (company_id in (select id from public.companies where owner_id = auth.uid()));
create policy response_alerts_company_insert on public.response_alerts
  for insert to authenticated
  with check (company_id in (select id from public.companies where owner_id = auth.uid()));
create policy response_alerts_company_update on public.response_alerts
  for update to authenticated
  using (company_id in (select id from public.companies where owner_id = auth.uid()))
  with check (company_id in (select id from public.companies where owner_id = auth.uid()));

revoke all on public.response_alerts from public, anon, authenticated;
grant select, insert, update on public.response_alerts to authenticated;

commit;
