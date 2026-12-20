import { createClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase com service role — SOMENTE servidor, nunca importar
 * em código de cliente. Usos: fila pilot_leads depois da checagem de
 * admin da plataforma (allowlist PLATFORM_ADMIN_EMAILS) e leitura do
 * nome da empresa (só o campo name) para a abertura da pesquisa
 * pública ativa. Nenhuma das tabelas tem leitura para anon.
 *
 * Retorna null quando SUPABASE_SERVICE_ROLE_KEY não está configurada;
 * quem chama degrada honestamente (tela mostra o que falta configurar).
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
