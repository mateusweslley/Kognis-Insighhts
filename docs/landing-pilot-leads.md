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

## Depois do formulário: criar conta

A tela de sucesso tem como ação principal **"Criar minha conta"** (fechar
continua no X/Esc), levando ao cadastro real (`/cadastro`, e-mail/senha).
Nome, WhatsApp, restaurante e cidade do lead viajam em `sessionStorage`
(`src/lib/pilot-lead-handoff.ts`, TTL de 2h, apagado ao criar a empresa) —
nunca na URL. O cadastro reconhece o lead, mostra o restaurante, grava os
dados como metadados do usuário e, com sessão ativa, cai direto no
onboarding, onde o nome da empresa e o segmento (Alimentação) já vêm
preenchidos. Com confirmação de e-mail pendente, o handoff sobrevive na aba
e o onboarding continua pré-preenchido após confirmar.

Ao concluir o cadastro (e de novo ao criar a empresa, idempotente), o app
chama `POST /api/pilot-leads/link`, que avança o lead para `onboarding` e o
vincula ao usuário via RPC `link_pilot_lead_to_account` (migration
`supabase/020_pilot_lead_account_link.sql`, colunas `linked_user_id`/
`linked_at`). A tabela continua sem leitura para anon/authenticated.

## Quem já tem conta

A sessão é resolvida no servidor (`src/app/page.tsx`), sem flash de estado
errado. Deslogado vê Entrar no topo e CTAs que abrem o formulário, com link
discreto "Já tenho conta" no modal e na tela de sucesso. Logado vê "Abrir
painel" no topo e "Abrir meu painel" no hero/piloto/CTA final — nenhum CTA
empurra o formulário de piloto para quem já é cliente, e o modal nem é
montado. Login e cadastro caem no dashboard/onboarding, nunca de volta na
landing.

## Estado e próximos passos

- A migration 019 foi aplicada na homologação com pré/pós-checks.
- A migration 020 é **versionada, não aplicada** pelo merge/deploy. Aplicar
  só após revisão e pré-checks separados, como nas migrations 016–019.
  Antes de aplicar, o vínculo responde `pending` e cadastro/onboarding
  seguem normalmente (o lead fica na fila do piloto).
- **Sem notificação automática nesta fatia**: leads são lidos no Supabase
  (dashboard/SQL) até existir um avisador (e-mail/WhatsApp) ou tela admin.
