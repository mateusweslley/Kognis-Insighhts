import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Vincula o lead do piloto à conta recém-criada e avança o lead para
 * "onboarding" (RPC link_pilot_lead_to_account, migration 020).
 *
 * Degradação honesta: enquanto a 020 não for aplicada, responde
 * { ok: false, pending: true } sem travar cadastro/onboarding — o lead
 * continua na fila do piloto e o vínculo pode ser refeito depois.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const leadId = (body as Record<string, unknown> | null)?.leadId;
  if (typeof leadId !== "string" || !UUID_PATTERN.test(leadId)) {
    return NextResponse.json({ ok: false, error: "invalid_lead_id" }, { status: 422 });
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  }

  const { data: linked, error } = await supabase.rpc("link_pilot_lead_to_account", {
    p_lead_id: leadId,
  });

  if (error) {
    return NextResponse.json({ ok: false, pending: true }, { status: 200 });
  }

  return NextResponse.json({ ok: linked === true, pending: linked !== true });
}
