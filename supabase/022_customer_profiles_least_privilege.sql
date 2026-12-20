-- Least-privilege nas tabelas de perfis consentidos (018).
-- A 018 concedeu intencionalmente apenas select/update em
-- customer_profiles, select/insert em customer_profile_consents e
-- select em customer_profile_responses, revogando public/anon — mas
-- NÃO revogou authenticated antes dos grants. Os default privileges
-- do Supabase deixaram authenticated com privilégios excessivos nas
-- três tabelas (inclusive DELETE em customer_profiles, sem policy de
-- delete; o RLS barra na prática, mas ACL não é substituída por RLS).
--
-- Esta migration fecha o excesso nas três tabelas e devolve só o que
-- o app usa: ler perfis/consentimentos/respostas, atualizar opt-out
-- em customer_profiles e inserir consentimento em
-- customer_profile_consents. A RPC register_customer_profile é
-- SECURITY DEFINER e não é afetada. service_role e o owner não são
-- alterados; policies e RLS ficam como estão.
--
-- Versionada em PR; NÃO aplicada por merge/deploy. Aplicar somente
-- após revisão/aprovação separada e pré-checks, como nas 016-021.
--
-- Rollback (manual, só se necessário — restaura o excesso, não usar
-- sem revisão): grant all on public.customer_profiles,
-- public.customer_profile_consents, public.customer_profile_responses
-- to authenticated;
begin;

revoke all on public.customer_profiles,
              public.customer_profile_consents,
              public.customer_profile_responses
  from public, anon, authenticated;

grant select, update on public.customer_profiles to authenticated;
grant select, insert on public.customer_profile_consents to authenticated;
grant select on public.customer_profile_responses to authenticated;

commit;

-- -------------------------------------------------------------------------
-- PRÉ-CHECK (somente leitura, rodar ANTES de aplicar e guardar o resultado)
-- -------------------------------------------------------------------------
-- Mostra os privilégios atuais; esperado antes: authenticated com
-- delete=true em customer_profiles (e possivelmente outros excessos).
--
-- select table_name, role_name,
--        has_table_privilege(role_name, 'public.' || table_name, 'SELECT')   as can_select,
--        has_table_privilege(role_name, 'public.' || table_name, 'INSERT')   as can_insert,
--        has_table_privilege(role_name, 'public.' || table_name, 'UPDATE')   as can_update,
--        has_table_privilege(role_name, 'public.' || table_name, 'DELETE')   as can_delete,
--        has_table_privilege(role_name, 'public.' || table_name, 'TRUNCATE') as can_truncate
-- from (values ('customer_profiles'),
--              ('customer_profile_consents'),
--              ('customer_profile_responses')) as t(table_name)
-- cross join (values ('anon'), ('authenticated'), ('service_role')) as r(role_name)
-- order by table_name, role_name;
--
-- -------------------------------------------------------------------------
-- PÓS-CHECKS (somente leitura, rodar DEPOIS de aplicar)
-- -------------------------------------------------------------------------
-- Repetir a consulta acima. Esperado depois:
--   anon: tudo false nas três tabelas.
--   authenticated: customer_profiles select/update=true, resto false;
--     customer_profile_consents select/insert=true, resto false;
--     customer_profile_responses select=true, resto false.
--   service_role: inalterado em relação ao pré-check.
--
-- PUBLIC sem ACL direta nas três tabelas (esperado: nenhuma linha):
-- select c.relname, x.privilege_type
-- from pg_class as c
-- cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) as x
-- where c.oid in ('public.customer_profiles'::regclass,
--                 'public.customer_profile_consents'::regclass,
--                 'public.customer_profile_responses'::regclass)
--   and x.grantee = 0;
--
-- RLS continua ligada e policies intactas (esperado: relrowsecurity=true
-- nas três; 2 policies em profiles, 2 em consents, 1 em responses):
-- select c.relname, c.relrowsecurity, count(p.polname) as policies
-- from pg_class as c
-- left join pg_policy as p on p.polrelid = c.oid
-- where c.oid in ('public.customer_profiles'::regclass,
--                 'public.customer_profile_consents'::regclass,
--                 'public.customer_profile_responses'::regclass)
-- group by c.relname, c.relrowsecurity
-- order by c.relname;
--
-- Smoke funcional após aplicar: abrir a lista de clientes no painel,
-- registrar um perfil pela pesquisa demo (RPC) e alternar opt-out de
-- um perfil de teste.
