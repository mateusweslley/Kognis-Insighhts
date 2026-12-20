# Landing institucional e leads do piloto

A rota raiz (`/`) é a landing institucional da Kognis (identidade SaaS clean,
hero com motion quadrado 1:1 animado na página). Entrar vai para `/login`
(ou `/dashboard` se já autenticado) e "Ver funcionando" abre a pesquisa demo
pública.

## Formulário "Testar grátis"

Campos: nome, WhatsApp, restaurante, cidade, salão/delivery/os dois e
consentimento de contato obrigatório, com honeypot anti-robô.

Ao enviar, o lead entra direto na fila do piloto: `POST /api/pilot-leads`
valida no servidor (`src/lib/pilot-leads.ts`) e chama a RPC
`submit_pilot_lead` (migration `supabase/019_pilot_leads.sql`), que grava em
`public.pilot_leads` com `status='novo'`, `source='landing'`, consentimento e
timestamps. O status evolui `novo → contatado → onboarding → piloto_ativo`
(ou `recusado`/`arquivado`).

Regras da RPC: validação de tamanhos/formato, consentimento obrigatório,
dedupe do mesmo WhatsApp em 7 dias, rate limit de 3 leads/WhatsApp/dia (hash
md5, sem IP) e 60/hora no total. A tabela tem RLS ligado sem policies:
anon/authenticated não leem nem escrevem direto; a única porta pública é a
RPC `SECURITY DEFINER`.

## Estado e próximos passos

- A migration 019 é **versionada, não aplicada** pelo merge/deploy. Aplicar
  só após revisão e pré-checks separados, como nas migrations 016–018.
- Antes de aplicar, o formulário responde erro honesto (503) com alternativa
  do Instagram — nunca finge captação.
- **Sem notificação automática nesta fatia**: leads são lidos no Supabase
  (dashboard/SQL) até existir um avisador (e-mail/WhatsApp) ou tela admin.
