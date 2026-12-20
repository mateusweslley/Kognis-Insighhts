import {
  PILOT_OPERATION_LABELS,
  buildPilotLeadWhatsappLink,
  formatWhatsappDisplay,
} from "@/lib/pilot-leads-admin";
import type { PilotOperationType } from "@/lib/pilot-leads";

export type PilotLeadNotification = {
  name: string;
  restaurant: string;
  city: string;
  operationType: PilotOperationType;
  whatsappNormalized: string;
};

export type LeadNotificationResult =
  | { sent: true }
  | { sent: false; reason: "not_configured" | "provider_error" };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildLeadNotificationEmail(lead: PilotLeadNotification) {
  const whatsappLink = buildPilotLeadWhatsappLink(lead);
  const operation = PILOT_OPERATION_LABELS[lead.operationType];
  const subject = `Lead novo do piloto: ${lead.restaurant} (${lead.city})`;
  const text = [
    "Lead novo na fila do piloto Kognis:",
    "",
    `Nome: ${lead.name}`,
    `Restaurante: ${lead.restaurant}`,
    `Cidade: ${lead.city}`,
    `Operação: ${operation}`,
    `WhatsApp: ${formatWhatsappDisplay(lead.whatsappNormalized)}`,
    "",
    `Chamar no WhatsApp (mensagem já pronta): ${whatsappLink}`,
    "",
    "Acompanhe a fila na tela Pilotos da Kognis.",
  ].join("\n");
  const html = [
    `<p>Lead novo na fila do piloto Kognis:</p>`,
    `<ul>`,
    `<li><strong>Nome:</strong> ${escapeHtml(lead.name)}</li>`,
    `<li><strong>Restaurante:</strong> ${escapeHtml(lead.restaurant)}</li>`,
    `<li><strong>Cidade:</strong> ${escapeHtml(lead.city)}</li>`,
    `<li><strong>Operação:</strong> ${escapeHtml(operation)}</li>`,
    `<li><strong>WhatsApp:</strong> ${escapeHtml(formatWhatsappDisplay(lead.whatsappNormalized))}</li>`,
    `</ul>`,
    `<p><a href="${escapeHtml(whatsappLink)}">Chamar no WhatsApp (mensagem já pronta)</a></p>`,
    `<p>Acompanhe a fila na tela Pilotos da Kognis.</p>`,
  ].join("");
  return { subject, text, html };
}

/**
 * Aviso interno de lead novo via Resend (API HTTP, sem SDK novo).
 * Configuração por variáveis de ambiente do servidor:
 * - RESEND_API_KEY: chave do provedor transacional
 * - LEAD_NOTIFICATION_EMAIL: e-mail que recebe o aviso (Mateus)
 * - LEAD_NOTIFICATION_FROM: remetente (opcional; padrão onboarding@resend.dev)
 *
 * Nunca lança: sem configuração ou com falha do provedor, loga e retorna
 * o motivo. O lead já foi gravado antes desta chamada — o formulário
 * nunca quebra por causa do aviso.
 */
export async function notifyNewPilotLead(
  lead: PilotLeadNotification,
): Promise<LeadNotificationResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.LEAD_NOTIFICATION_EMAIL?.trim();
  if (!apiKey || !to) {
    console.warn(
      "[pilot-leads] aviso por e-mail não configurado (RESEND_API_KEY/LEAD_NOTIFICATION_EMAIL); lead gravado sem aviso.",
    );
    return { sent: false, reason: "not_configured" };
  }

  const from =
    process.env.LEAD_NOTIFICATION_FROM?.trim() || "Kognis <onboarding@resend.dev>";
  const email = buildLeadNotificationEmail(lead);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], ...email }),
    });
    if (!response.ok) {
      console.error(
        `[pilot-leads] provedor de e-mail respondeu ${response.status}; lead gravado sem aviso.`,
      );
      return { sent: false, reason: "provider_error" };
    }
    return { sent: true };
  } catch (error) {
    console.error("[pilot-leads] falha ao enviar aviso por e-mail:", error);
    return { sent: false, reason: "provider_error" };
  }
}
