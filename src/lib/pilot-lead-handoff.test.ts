import { describe, expect, it, vi } from "vitest";

import {
  clearPilotLeadHandoff,
  linkPilotLeadToAccount,
  parsePilotLeadHandoff,
  readPilotLeadHandoff,
  savePilotLeadHandoff,
  PILOT_LEAD_HANDOFF_KEY,
  PILOT_LEAD_HANDOFF_TTL_MS,
} from "@/lib/pilot-lead-handoff";

const input = {
  leadId: "123e4567-e89b-12d3-a456-426614174000",
  name: "Maria Dona",
  whatsapp: "(85) 99999-0000",
  restaurant: "Restaurante Exemplo",
  city: "Fortaleza",
  operationType: "salao" as const,
};

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

describe("pilot lead handoff (sucesso do formulário -> criar conta)", () => {
  it("salva e lê o lead para pré-preencher cadastro/onboarding", () => {
    const storage = fakeStorage();
    const now = 1_700_000_000_000;
    expect(savePilotLeadHandoff(input, storage, now)).toBe(true);
    expect(readPilotLeadHandoff(storage, now + 1000)).toEqual({
      ...input,
      savedAt: now,
    });
  });

  it("não coloca dado pessoal em URL: handoff vive só no storage", () => {
    const storage = fakeStorage();
    savePilotLeadHandoff(input, storage);
    const stored = storage.map.get(PILOT_LEAD_HANDOFF_KEY) ?? "";
    expect(stored).toContain("Restaurante Exemplo");
    expect(PILOT_LEAD_HANDOFF_KEY).not.toContain("Maria");
  });

  it("expira após o TTL e limpa o storage", () => {
    const storage = fakeStorage();
    const now = 1_700_000_000_000;
    savePilotLeadHandoff(input, storage, now);
    expect(readPilotLeadHandoff(storage, now + PILOT_LEAD_HANDOFF_TTL_MS + 1)).toBeNull();
    expect(storage.map.has(PILOT_LEAD_HANDOFF_KEY)).toBe(false);
  });

  it("rejeita payload inválido ou incompleto", () => {
    expect(parsePilotLeadHandoff(null)).toBeNull();
    expect(parsePilotLeadHandoff({ ...input, savedAt: Date.now(), city: "" })).toBeNull();
    expect(
      parsePilotLeadHandoff({ ...input, savedAt: Date.now(), operationType: "x" }),
    ).toBeNull();
  });

  it("clear remove o handoff após o uso", () => {
    const storage = fakeStorage();
    savePilotLeadHandoff(input, storage);
    clearPilotLeadHandoff(storage);
    expect(readPilotLeadHandoff(storage)).toBeNull();
  });

  it("sem storage (SSR) não quebra", () => {
    expect(savePilotLeadHandoff(input, null)).toBe(false);
    expect(readPilotLeadHandoff(null)).toBeNull();
    expect(() => clearPilotLeadHandoff(null)).not.toThrow();
  });
});

describe("linkPilotLeadToAccount", () => {
  it("sem leadId não chama o endpoint", async () => {
    const fetchFn = vi.fn();
    await expect(linkPilotLeadToAccount(null, fetchFn as never)).resolves.toBe("skipped");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("retorna linked quando o servidor confirma", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    }));
    await expect(linkPilotLeadToAccount(input.leadId, fetchFn as never)).resolves.toBe(
      "linked",
    );
  });

  it("migration 020 não aplicada degrada para pending sem travar", async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: false, pending: true }),
    }));
    await expect(linkPilotLeadToAccount(input.leadId, fetchFn as never)).resolves.toBe(
      "pending",
    );
  });

  it("falha de rede degrada para pending", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(linkPilotLeadToAccount(input.leadId, fetchFn as never)).resolves.toBe(
      "pending",
    );
  });
});
