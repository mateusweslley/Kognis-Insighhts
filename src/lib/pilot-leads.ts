export const PILOT_LEAD_CONSENT_TEXT =
  "Autorizo a Kognis a entrar em contato pelo WhatsApp informado para apresentar o piloto gratuito e combinar a implantação. (v1)";

export const PILOT_OPERATION_TYPES = ["salao", "delivery", "ambos"] as const;
export type PilotOperationType = (typeof PILOT_OPERATION_TYPES)[number];

export type PilotLeadInput = {
  name: string;
  whatsapp: string;
  restaurant: string;
  city: string;
  operationType: PilotOperationType;
  consent: boolean;
};

export type PilotLeadValidation =
  | { ok: true; value: PilotLeadInput & { whatsappNormalized: string } }
  | { ok: false; errors: Record<string, string> };

/** Normaliza WhatsApp brasileiro para 55 + DDD + número. Retorna null se inválido. */
export function normalizeWhatsapp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("55") && digits.length > 11) digits = digits.slice(2);
  if (!/^[1-9][0-9](9[0-9]{8}|[2-9][0-9]{7})$/.test(digits)) return null;
  return `55${digits}`;
}

function cleanText(raw: unknown, min: number, max: number): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().replace(/\s+/g, " ");
  if (value.length < min || value.length > max) return null;
  return value;
}

export function validatePilotLead(input: unknown): PilotLeadValidation {
  const data = (input ?? {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const name = cleanText(data.name, 2, 120);
  if (!name) errors.name = "Informe seu nome.";

  const whatsappNormalized = normalizeWhatsapp(data.whatsapp);
  if (!whatsappNormalized) errors.whatsapp = "Informe um WhatsApp válido com DDD.";

  const restaurant = cleanText(data.restaurant, 2, 120);
  if (!restaurant) errors.restaurant = "Informe o nome do restaurante.";

  const city = cleanText(data.city, 2, 80);
  if (!city) errors.city = "Informe a cidade.";

  const operationType = PILOT_OPERATION_TYPES.includes(
    data.operationType as PilotOperationType,
  )
    ? (data.operationType as PilotOperationType)
    : null;
  if (!operationType) errors.operationType = "Escolha salão, delivery ou os dois.";

  const consent = data.consent === true;
  if (!consent) errors.consent = "É preciso autorizar o contato para entrar no piloto.";

  if (!name || !whatsappNormalized || !restaurant || !city || !operationType || !consent) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      name,
      whatsapp: typeof data.whatsapp === "string" ? data.whatsapp.trim() : "",
      whatsappNormalized,
      restaurant,
      city,
      operationType,
      consent,
    },
  };
}
