import { notFound } from "next/navigation";

import { AppShellClient } from "@/components/layout/app-shell-client";
import { PageContainer } from "@/components/layout/page-container";
import { PilotosQueue, type PilotLeadRow } from "@/components/pilotos/pilotos-queue";
import { getPlatformAdminEmail } from "@/lib/platform-admin.server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BASE_COLUMNS =
  "id, name, whatsapp_normalized, restaurant_name, city, operation_type, status, source, created_at, linked_user_id";

/**
 * Fila do piloto — área interna da Kognis, restrita ao admin da
 * plataforma (allowlist PLATFORM_ADMIN_EMAILS). Quem não é admin recebe
 * 404, como se a tela não existisse. A leitura é server-side com service
 * role; a tabela não tem leitura para anon/authenticated.
 */
export default async function PilotosPage() {
  const adminEmail = await getPlatformAdminEmail();
  if (!adminEmail) notFound();

  const admin = createAdminClient();

  let leads: PilotLeadRow[] = [];
  let loadError: string | null = null;

  if (!admin) {
    loadError =
      "Falta configurar SUPABASE_SERVICE_ROLE_KEY no servidor para ler a fila do piloto.";
  } else {
    // admin_note vem da migration 021; sem ela, lê as colunas base.
    const withNote = await admin
      .from("pilot_leads")
      .select(`${BASE_COLUMNS}, admin_note`)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!withNote.error) {
      leads = (withNote.data ?? []) as PilotLeadRow[];
    } else {
      const base = await admin
        .from("pilot_leads")
        .select(BASE_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(200);
      if (base.error) {
        loadError = "Não foi possível carregar a fila do piloto agora.";
      } else {
        leads = ((base.data ?? []) as Omit<PilotLeadRow, "admin_note">[]).map(
          (lead) => ({ ...lead, admin_note: null }),
        );
      }
    }
  }

  return (
    <AppShellClient companyName="Kognis · interno" showPilotos>
      <PageContainer size="wide">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-text-primary">Pilotos</h1>
          <p className="text-sm text-text-secondary">
            Fila de restaurantes que pediram o piloto gratuito. Lead novo sem
            contato no mesmo dia esfria — chame no WhatsApp e mova o status.
          </p>
        </header>
        {loadError ? (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            {loadError}
          </p>
        ) : (
          <PilotosQueue initialLeads={leads} />
        )}
      </PageContainer>
    </AppShellClient>
  );
}
