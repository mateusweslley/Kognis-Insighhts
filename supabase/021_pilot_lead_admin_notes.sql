-- Observação e auditoria mínima na fila do piloto (tela Pilotos).
-- A tela é restrita ao admin da plataforma (allowlist por e-mail no app)
-- e lê/escreve server-side com service role; esta migration NÃO abre
-- leitura para anon/authenticated — a tabela continua sem policies.
--
-- Versionada com o PR da tela Pilotos + aviso por e-mail; NÃO aplicada
-- por merge/deploy. Aplicar somente após revisão/aprovação separada e
-- pré-checks, como nas 016-020. Sem ela, a tela lê a fila normalmente
-- (colunas base) e salvar status/observação responde erro honesto.
--
-- Rollback (manual, só se necessário):
--   alter table public.pilot_leads drop column if exists admin_note;
--   alter table public.pilot_leads drop column if exists status_updated_at;
--   alter table public.pilot_leads drop column if exists status_updated_by;
begin;

alter table public.pilot_leads
  add column if not exists admin_note text
    check (admin_note is null or char_length(admin_note) <= 500);
alter table public.pilot_leads
  add column if not exists status_updated_at timestamptz;
alter table public.pilot_leads
  add column if not exists status_updated_by text
    check (status_updated_by is null or char_length(status_updated_by) <= 200);

commit;
