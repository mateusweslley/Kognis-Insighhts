import { isPlatformAdminEmail } from "@/lib/pilot-leads-admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Retorna o e-mail do usuário logado somente se ele for admin da
 * plataforma (allowlist PLATFORM_ADMIN_EMAILS); caso contrário null.
 * Cliente comum logado nunca passa daqui.
 */
export async function getPlatformAdminEmail(): Promise<string | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  return isPlatformAdminEmail(user.email, process.env.PLATFORM_ADMIN_EMAILS)
    ? user.email
    : null;
}
