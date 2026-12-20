import type { PilotOperationType } from "@/lib/pilot-leads";

export const PILOT_LEAD_STATUSES = [
  "novo",
  "contatado",
  "onboarding",
  "piloto_ativo",
  "recusado",
  "arquivado",
] as const;
export type PilotLeadStatus = (typeof PILOT_LEAD_STATUSES)[number];

export const PILOT_LEAD_STATUS_LABELS: Record<PilotLeadStatus, string> = {
  novo: "Novo",
  contatado: "Contatado",
  onboarding: "Onboarding",
  piloto_ativo: "Piloto ativo",
  recusado: "Recusado",
  arquivado: "Arquivado",
};

export const PILOT_OPERATION_LABELS: Record<PilotOperationType, string> = {
  salao: "Salão",
  delivery: "Delivery",
  ambos: "Salão e delivery",
};

export function isPilotLeadStatus(value: unknown): value is PilotLeadStatus {
  return (
    typeof value === "string" &&
    (PILOT_LEAD_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * Admin da plataforma = e-mail na allowlist PLATFORM_ADMIN_EMAILS
 * (separada por vírgula). Sem allowlist configurada, ninguém é admin —
 * a tela Pilotos fica invisível para todo mundo, inclusive logados.
 */
export function isPlatformAdminEmail(
  email: string | null | undefined,
  allowlistRaw: string | undefined,
): boolean {
  if (!email || !allowlistRaw) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allowlistRaw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

/** Mensagem aprovada por Mateus em 20/12/2026 — não alterar sem aprovação. */
export function buildPilotLeadWhatsappMessage(lead: {
  name: string;
  restaurant: string;
}): string {
  const firstName = lead.name.trim().split(/\s+/)[0] ?? lead.name.trim();
  return [
    `Oi, ${firstName}! Aqui é o Mateus, da Kognis. Vi que você pediu o piloto gratuito pro ${lead.restaurant.trim()} 🙌`,
    "",
    "Funciona assim: eu configuro a pesquisa e o QR Code pra mesa, o cliente responde em menos de 1 minuto e ganha um cupom pra voltar — e você enxerga a nota e o motivo no painel.",
    "",
    "Posso te mostrar rapidinho como fica e já deixar configurado? Me diz um horário bom hoje ou amanhã.",
  ].join("\n");
}

export function buildPilotLeadWhatsappLink(lead: {
  name: string;
  restaurant: string;
  whatsappNormalized: string;
}): string {
  const digits = lead.whatsappNormalized.replace(/\D/g, "");
  const text = encodeURIComponent(buildPilotLeadWhatsappMessage(lead));
  return `https://wa.me/${digits}?text=${text}`;
}

/** Exibe 5585999999999 como (85) 99999-9999 quando o formato permite. */
export function formatWhatsappDisplay(whatsappNormalized: string): string {
  const digits = whatsappNormalized.replace(/\D/g, "");
  const local = digits.startsWith("55") ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return whatsappNormalized;
}
