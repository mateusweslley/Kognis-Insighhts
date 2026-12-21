export type AlertStatus = "novo" | "em_contato" | "recuperado" | "nao_recuperado" | "ignorado";

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  novo: "Novo",
  em_contato: "Em contato",
  recuperado: "Recuperado",
  nao_recuperado: "Não recuperado",
  ignorado: "Ignorado",
};

export function isAlertStatus(value: unknown): value is AlertStatus {
  return typeof value === "string" && value in ALERT_STATUS_LABELS;
}

export function isLowRating(rating: number | null | undefined): boolean {
  return typeof rating === "number" && rating >= 1 && rating <= 2;
}

/** Agrupa alertas da mesma pessoa (mesma chave) dentro de 24h. */
export function groupAlertsWithin24h<T extends { createdAt: string; personKey: string | null }>(
  alerts: T[],
): (T & { occurrences: number })[] {
  const sorted = [...alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups: (T & { occurrences: number })[] = [];
  for (const alert of sorted) {
    const existing = alert.personKey
      ? groups.find(
          (g) =>
            g.personKey === alert.personKey &&
            Math.abs(Date.parse(g.createdAt) - Date.parse(alert.createdAt)) <= 24 * 60 * 60 * 1000,
        )
      : undefined;
    if (existing) existing.occurrences += 1;
    else groups.push({ ...alert, occurrences: 1 });
  }
  return groups;
}

export function recoveryWhatsAppUrl(whatsapp: string, name: string | null, companyName: string): string {
  const digits = whatsapp.replace(/\D/g, "");
  const first = name?.trim().split(/\s+/)[0];
  const message = `Oi${first ? `, ${first}` : ""}! Aqui é da ${companyName}. Vi sua avaliação e queria pedir desculpas pela experiência — não é o padrão que a gente quer entregar. Posso te oferecer um retorno por nossa conta para compensar? Me conta o que aconteceu para a gente corrigir.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
