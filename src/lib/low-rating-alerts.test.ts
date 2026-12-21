import { describe, expect, it } from "vitest";
import { groupAlertsWithin24h, isLowRating, recoveryWhatsAppUrl } from "./low-rating-alerts";

describe("isLowRating", () => {
  it("alerta só nota 1-2", () => {
    expect(isLowRating(1)).toBe(true);
    expect(isLowRating(2)).toBe(true);
    expect(isLowRating(3)).toBe(false);
    expect(isLowRating(null)).toBe(false);
  });
});

describe("groupAlertsWithin24h", () => {
  it("agrupa mesma pessoa em 24h e mantém as demais", () => {
    const grouped = groupAlertsWithin24h([
      { createdAt: "2026-12-20T12:00:00Z", personKey: "ana" },
      { createdAt: "2026-12-20T18:00:00Z", personKey: "ana" },
      { createdAt: "2026-12-18T12:00:00Z", personKey: "ana" },
      { createdAt: "2026-12-20T13:00:00Z", personKey: null },
    ]);
    expect(grouped).toHaveLength(3);
    expect(grouped[0].occurrences).toBe(2);
  });
});

describe("recoveryWhatsAppUrl", () => {
  it("monta wa.me com mensagem de recuperação", () => {
    const url = recoveryWhatsAppUrl("+55 (85) 99999-0000", "Ana Silva", "Restaurante Exemplo");
    expect(url.startsWith("https://wa.me/5585999990000?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Ana");
  });
});
