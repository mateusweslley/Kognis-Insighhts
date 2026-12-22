import { NextResponse } from "next/server";

import { notifyNewPilotLead } from "@/lib/lead-notification.server";
import { PILOT_LEAD_CONSENT_TEXT, validatePilotLead } from "@/lib/pilot-leads";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Recebe o formulário "Quero participar do piloto" da landing e envia o lead para a
 * fila do piloto (public.pilot_leads via RPC submit_pilot_lead, migration
 * 019). Sucesso só é retornado quando o lead é gravado de verdade; se a
 * RPC ainda não estiver aplicada/indisponível, retorna erro honesto com a
 * alternativa do Instagram — nunca finge captação.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const data = (body ?? {}) as Record<string, unknown>;

  // Honeypot: campo invisível que só robô preenche. Não grava nada.
  if (typeof data.website === "string" && data.website.trim() !== "") {
    return NextResponse.json({ ok: true }, { status: 200 });
  }

  const validation = validatePilotLead(data);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: "validation", fields: validation.errors },
      { status: 422 },
    );
  }

  const lead = validation.value;
  const supabase = createClient();
  const { data: leadId, error } = await supabase.rpc("submit_pilot_lead", {
    p_name: lead.name,
    p_whatsapp: lead.whatsappNormalized,
    p_restaurant: lead.restaurant,
    p_city: lead.city,
    p_operation_type: lead.operationType,
    p_consent: true,
    p_consent_text: PILOT_LEAD_CONSENT_TEXT,
  });

  if (error || !leadId) {
    const rateLimited = error?.message?.includes("rate_limited");
    return NextResponse.json(
      {
        ok: false,
        error: rateLimited ? "rate_limited" : "lead_unavailable",
        message: rateLimited
          ? "Recebemos muitas tentativas deste WhatsApp hoje. Tente amanhã ou fale com a gente no Instagram @kognisinsights."
          : "Não conseguimos registrar agora. Fale com a gente no Instagram @kognisinsights que a gente te coloca no piloto por lá.",
      },
      { status: rateLimited ? 429 : 503 },
    );
  }

  // Lead gravado: aviso interno por e-mail (nunca para o lead). Falha ou
  // falta de configuração do provedor não quebra o formulário.
  await notifyNewPilotLead({
    name: lead.name,
    restaurant: lead.restaurant,
    city: lead.city,
    operationType: lead.operationType,
    whatsappNormalized: lead.whatsappNormalized,
  });

  return NextResponse.json({ ok: true, leadId }, { status: 201 });
}
