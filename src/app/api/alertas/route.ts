import { NextRequest, NextResponse } from "next/server";

import { requireCurrentCompany } from "@/lib/company";
import { isAlertStatus } from "@/lib/low-rating-alerts";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(request: NextRequest) {
  const company = await requireCurrentCompany();
  const body = (await request.json().catch(() => null)) as { responseId?: string; status?: string } | null;
  if (!body?.responseId || !isAlertStatus(body.status)) {
    return NextResponse.json({ error: "Status inválido." }, { status: 400 });
  }
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from("response_alerts").upsert(
    {
      response_id: body.responseId,
      company_id: company.id,
      status: body.status,
      handled_by: userData.user?.id ?? null,
      handled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "response_id" },
  );
  if (error) {
    return NextResponse.json(
      { error: "Status ainda não pode ser salvo neste ambiente (migration 023 pendente de aplicação)." },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true });
}
