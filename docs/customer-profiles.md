# Perfis consentidos e clientes

Ao fim da pesquisa, depois da resposta/cupom já registrados, o cliente pode
opcionalmente criar um perfil naquela empresa com nome e WhatsApp e/ou e-mail.
Ignorar o convite não afeta resposta nem cupom; resposta anônima continua possível.

Consentimentos são separados e desmarcados por padrão:

- cupom;
- pesquisas futuras;
- ofertas/novidades.

Cada decisão grava finalidade, sim/não, versão do texto, origem e data em
`customer_profile_consents` (histórico append-only). Deixar contato para cupom
não autoriza pesquisas ou ofertas.

Perfis são por empresa e deduplicados por WhatsApp/e-mail normalizados dentro
da empresa. A lista `/clientes` mostra busca, origem, última resposta, respostas,
cupons, consentimentos atuais, opt-out e aceitação aproximada de 30 dias
(perfis criados ÷ respostas). Convite é manual e individual por `wa.me` ou
`mailto`, somente com consentimento de pesquisas e sem opt-out. Não há disparo
em massa nesta fatia.

Privacidade: contato não entra no dashboard nem no CSV de respostas. `anon`
não lê tabelas de perfil; escrita pública só pela RPC
`register_customer_profile`, que exige pesquisa ativa e resposta recente daquela
pesquisa. Dono autenticado lê/atualiza apenas perfis da própria empresa via RLS.

A migration `supabase/018_customer_profiles.sql` é versionada com o PR e não é
aplicada por merge/deploy. Antes de aplicar: revisão, pré-checks, backup/PITR
ou aceitação explícita só para homologação, pós-checks e smoke. Sem a 018, a
pesquisa continua funcionando e a tela Clientes informa que perfis ainda não
estão ativos.
