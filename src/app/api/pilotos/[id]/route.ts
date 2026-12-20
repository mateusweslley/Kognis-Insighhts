import { NextResponse } from "next/server";

import { isPilotLeadStatus } from "@/lib/pilot-leads-admin";
import { getPlatformAdminEmail } from "@/lib/platform-admin.server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Atualiza status/observação de um lead da fila do piloto.
 * Só admin da plataforma (allowlist PLATFORM_ADMIN_EMAILS); a escrita é
 * server-side com service role. Cliente comum recebe 404.
 */
export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  const adminEmail = await getPlatformAdminEmail();
  if (!adminEmail) {
    return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const data = (body ?? {}) as Record<string, unknown>;

  const update: Record<string, unknown> = {
    status_updated_at: new Date().toISOString(),
    status_updated_by: adminEmail,
  };
  if (data.status !== undefined) {
    if (!isPilotLeadStatus(data.status)) {
      return NextResponse.json(
        { ok: false, error: "invalid_status", message: "Status inválido." },
        { status: 422 },
      );
    }
    update.status = data.status;
  }
  if (data.adminNote !== undefined) {
    if (typeof data.adminNote !== "string" || data.adminNote.length > 500) {
      return NextResponse.json(
        {
          ok: false,
          error: "invalid_note",
          message: "Observação deve ter até 500 caracteres.",
        },
        { status: 422 },
      );
    }
    update.admin_note = data.adminNote.trim() || null;
  }
  if (update.status === undefined && update.admin_note === undefined) {
    return NextResponse.json(
      { ok: false, error: "empty_update", message: "Nada para salvar." },
      { status: 422 },
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "not_configured",
        message:
          "Falta configurar SUPABASE_SERVICE_ROLE_KEY no servidor para atualizar a fila.",
      },
      { status: 503 },
    );
  }

  const { data: updated, error } = await admin
    .from("pilot_leads")
    .update(update)
    .eq("id", params.id)
    .select("id")
    .maybeSingle();

  if (error) {
    const missingColumn = /admin_note|status_updated/.test(error.message);
    return NextResponse.json(
      {
        ok: false,
        error: missingColumn ? "migration_pending" : "update_failed",
        message: missingColumn
          ? "A migration 021 (observação/auditoria do lead) ainda não foi aplicada."
          : "Não foi possível salvar agora.",
      },
      { status: 503 },
    );
  }
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "not_found", message: "Lead não encontrado." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true });
}
