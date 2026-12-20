import { describe, expect, it } from "vitest";

import { buildLeadNotificationEmail } from "@/lib/lead-notification.server";
import {
  buildPilotLeadWhatsappLink,
  buildPilotLeadWhatsappMessage,
  formatWhatsappDisplay,
  isPilotLeadStatus,
  isPlatformAdminEmail,
} from "@/lib/pilot-leads-admin";

describe("isPlatformAdminEmail", () => {
  it("aceita e-mail da allowlist, sem diferenciar caixa/espaços", () => {
    expect(
      isPlatformAdminEmail(" Mateus@Exemplo.com ", "outro@x.com, mateus@exemplo.com"),
    ).toBe(true);
  });

  it("nega cliente comum e allowlist vazia/ausente", () => {
    expect(isPlatformAdminEmail("cliente@restaurante.com", "mateus@exemplo.com")).toBe(false);
    expect(isPlatformAdminEmail("mateus@exemplo.com", undefined)).toBe(false);
    expect(isPlatformAdminEmail("mateus@exemplo.com", "")).toBe(false);
    expect(isPlatformAdminEmail(null, "mateus@exemplo.com")).toBe(false);
  });
});

describe("mensagem de WhatsApp aprovada", () => {
  it("usa o primeiro nome e o restaurante, com o texto aprovado", () => {
    const message = buildPilotLeadWhatsappMessage({
      name: "João Silva",
      restaurant: "Sabor da Casa",
    });
    expect(message).toContain(
      "Oi, João! Aqui é o Mateus, da Kognis. Vi que você pediu o piloto gratuito pro Sabor da Casa 🙌",
    );
    expect(message).toContain("QR Code pra mesa");
    expect(message).toContain("Me diz um horário bom hoje ou amanhã.");
    expect(message).not.toContain("R$");
  });

  it("monta link wa.me com a mensagem codificada", () => {
    const link = buildPilotLeadWhatsappLink({
      name: "João",
      restaurant: "Sabor da Casa",
      whatsappNormalized: "5585999999999",
    });
    expect(link.startsWith("https://wa.me/5585999999999?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toContain("Oi, João!");
  });
});

describe("formatWhatsappDisplay", () => {
  it("formata celular e fixo brasileiros", () => {
    expect(formatWhatsappDisplay("5585999999999")).toBe("(85) 99999-9999");
    expect(formatWhatsappDisplay("558532221111")).toBe("(85) 3222-1111");
  });
});

describe("isPilotLeadStatus", () => {
  it("aceita só os status da fila", () => {
    expect(isPilotLeadStatus("novo")).toBe(true);
    expect(isPilotLeadStatus("piloto_ativo")).toBe(true);
    expect(isPilotLeadStatus("qualquer")).toBe(false);
    expect(isPilotLeadStatus(42)).toBe(false);
  });
});

describe("e-mail de aviso de lead novo", () => {
  it("traz nome, restaurante, cidade, operação e link de WhatsApp", () => {
    const email = buildLeadNotificationEmail({
      name: "João Silva",
      restaurant: "Sabor da Casa",
      city: "Maracanaú",
      operationType: "ambos",
      whatsappNormalized: "5585999999999",
    });
    expect(email.subject).toContain("Sabor da Casa");
    expect(email.subject).toContain("Maracanaú");
    expect(email.text).toContain("João Silva");
    expect(email.text).toContain("Salão e delivery");
    expect(email.text).toContain("https://wa.me/5585999999999?text=");
    expect(email.html).toContain("Chamar no WhatsApp");
  });

  it("escapa HTML vindo do formulário", () => {
    const email = buildLeadNotificationEmail({
      name: "<script>alert(1)</script>",
      restaurant: "A & B",
      city: "Fortaleza",
      operationType: "salao",
      whatsappNormalized: "5585999999999",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("A &amp; B");
  });
});
