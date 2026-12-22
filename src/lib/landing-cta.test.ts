import { describe, expect, it } from "vitest";

import { resolveLandingCtas } from "@/lib/landing-cta";

describe("resolveLandingCtas (experiência de quem já tem conta)", () => {
  it("deslogado: Entrar no topo e CTA abre o formulário do piloto", () => {
    const ctas = resolveLandingCtas(false);
    expect(ctas.headerSecondary).toEqual({ label: "Entrar", href: "/login" });
    expect(ctas.primary).toEqual({ label: "Quero participar do piloto", action: "open-pilot-form" });
    expect(ctas.alreadyHasAccount).toEqual({ label: "Já tenho conta", href: "/login" });
  });

  it("logado: CTA principal abre o painel, sem empurrar formulário de piloto", () => {
    const ctas = resolveLandingCtas(true);
    expect(ctas.primary).toEqual({ label: "Abrir meu painel", action: "open-dashboard" });
    expect(ctas.headerSecondary).toBeNull();
    expect(ctas.alreadyHasAccount).toBeNull();
  });
});
