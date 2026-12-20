import { describe, expect, it } from "vitest";

import { normalizeWhatsapp, validatePilotLead } from "@/lib/pilot-leads";

const valid = {
  name: "Maria Dona",
  whatsapp: "(85) 99999-0000",
  restaurant: "Restaurante Exemplo",
  city: "Fortaleza",
  operationType: "salao",
  consent: true,
};

describe("normalizeWhatsapp", () => {
  it("normaliza com DDD e máscara", () => {
    expect(normalizeWhatsapp("(85) 99999-0000")).toBe("5585999990000");
  });
  it("aceita com código do país", () => {
    expect(normalizeWhatsapp("+55 85 99999-0000")).toBe("5585999990000");
  });
  it("rejeita número curto ou sem DDD válido", () => {
    expect(normalizeWhatsapp("99999-0000")).toBeNull();
    expect(normalizeWhatsapp("(05) 99999-0000")).toBeNull();
    expect(normalizeWhatsapp("")).toBeNull();
    expect(normalizeWhatsapp(123)).toBeNull();
  });
});

describe("validatePilotLead", () => {
  it("aceita lead válido e normaliza o WhatsApp", () => {
    const result = validatePilotLead(valid);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.whatsappNormalized).toBe("5585999990000");
  });

  it("exige consentimento", () => {
    const result = validatePilotLead({ ...valid, consent: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.consent).toBeTruthy();
  });

  it("rejeita operação inválida e campos vazios", () => {
    const result = validatePilotLead({ ...valid, operationType: "outro", name: " " });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.operationType).toBeTruthy();
      expect(result.errors.name).toBeTruthy();
    }
  });

  it("rejeita entrada que não é objeto", () => {
    expect(validatePilotLead(null).ok).toBe(false);
    expect(validatePilotLead("x").ok).toBe(false);
  });
});
