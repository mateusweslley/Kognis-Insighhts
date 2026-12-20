import {
  PILOT_OPERATION_TYPES,
  type PilotOperationType,
} from "@/lib/pilot-leads";

/**
 * Ponte entre o formulário do piloto na landing e a criação de conta.
 *
 * Os dados do lead (nome, WhatsApp, restaurante, cidade) viajam em
 * sessionStorage — nunca na URL — para pré-preencher o cadastro/onboarding
 * sem expor dado pessoal em link, histórico ou log. O registro expira em
 * 2 horas e é apagado assim que a empresa é criada no onboarding.
 */
export const PILOT_LEAD_HANDOFF_KEY = "kognis:pilot-lead-handoff";
export const PILOT_LEAD_HANDOFF_TTL_MS = 2 * 60 * 60 * 1000;

export type PilotLeadHandoff = {
  leadId: string | null;
  name: string;
  whatsapp: string;
  restaurant: string;
  city: string;
  operationType: PilotOperationType;
  savedAt: number;
};

export type PilotLeadHandoffInput = Omit<PilotLeadHandoff, "savedAt">;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function clean(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  return text.length >= 1 && text.length <= max ? text : null;
}

/** Valida um handoff lido do storage; retorna null se inválido/expirado. */
export function parsePilotLeadHandoff(
  raw: unknown,
  now: number = Date.now(),
): PilotLeadHandoff | null {
  const data = (raw ?? {}) as Record<string, unknown>;
  const name = clean(data.name, 120);
  const whatsapp = clean(data.whatsapp, 32);
  const restaurant = clean(data.restaurant, 120);
  const city = clean(data.city, 80);
  const operationType = PILOT_OPERATION_TYPES.includes(
    data.operationType as PilotOperationType,
  )
    ? (data.operationType as PilotOperationType)
    : null;
  const savedAt = typeof data.savedAt === "number" ? data.savedAt : null;
  const leadId =
    typeof data.leadId === "string" && data.leadId.trim() !== ""
      ? data.leadId.trim()
      : null;

  if (!name || !whatsapp || !restaurant || !city || !operationType || !savedAt) {
    return null;
  }
  if (now - savedAt > PILOT_LEAD_HANDOFF_TTL_MS || savedAt > now) {
    return null;
  }

  return { leadId, name, whatsapp, restaurant, city, operationType, savedAt };
}

export function savePilotLeadHandoff(
  input: PilotLeadHandoffInput,
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      PILOT_LEAD_HANDOFF_KEY,
      JSON.stringify({ ...input, savedAt: now }),
    );
    return true;
  } catch {
    return false;
  }
}

export function readPilotLeadHandoff(
  storage: StorageLike | null = defaultStorage(),
  now: number = Date.now(),
): PilotLeadHandoff | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PILOT_LEAD_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = parsePilotLeadHandoff(JSON.parse(raw), now);
    if (!parsed) storage.removeItem(PILOT_LEAD_HANDOFF_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function clearPilotLeadHandoff(
  storage: StorageLike | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(PILOT_LEAD_HANDOFF_KEY);
  } catch {
    // sessionStorage indisponível: nada a limpar.
  }
}

/**
 * Pede ao servidor para avançar o lead para "onboarding" vinculando-o à
 * conta recém-criada. Degradação honesta: se a migration 020 ainda não foi
 * aplicada, o endpoint responde pending e o fluxo segue sem travar.
 */
export async function linkPilotLeadToAccount(
  leadId: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<"linked" | "pending" | "skipped"> {
  if (!leadId) return "skipped";
  try {
    const response = await fetchFn("/api/pilot-leads/link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      pending?: boolean;
    };
    if (response.ok && result.ok) return "linked";
    return "pending";
  } catch {
    return "pending";
  }
}
