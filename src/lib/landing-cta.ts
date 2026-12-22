/**
 * Experiência da landing conforme a sessão.
 *
 * A sessão é resolvida no servidor (src/app/page.tsx) e chega pronta ao
 * hero — sem flash de "Entrar/Quero participar do piloto" para quem já tem conta.
 *
 * - Deslogado: Entrar no topo, CTA principal abre o formulário do piloto.
 * - Logado: topo e hero levam ao painel; nenhum CTA empurra o formulário
 *   de piloto para quem já é cliente.
 */
export type LandingCtas = {
  /** Ação do topo ao lado do CTA principal. */
  headerSecondary: { label: string; href: string } | null;
  /** CTA principal do topo/hero/piloto/CTA final. */
  primary: { label: string; action: "open-pilot-form" | "open-dashboard" };
  /** Link discreto para quem já tem conta (modal/sucesso do formulário). */
  alreadyHasAccount: { label: string; href: string } | null;
};

export function resolveLandingCtas(isAuthenticated: boolean): LandingCtas {
  if (isAuthenticated) {
    return {
      headerSecondary: null,
      primary: { label: "Abrir meu painel", action: "open-dashboard" },
      alreadyHasAccount: null,
    };
  }
  return {
    headerSecondary: { label: "Entrar", href: "/login" },
    primary: { label: "Quero participar do piloto", action: "open-pilot-form" },
    alreadyHasAccount: { label: "Já tenho conta", href: "/login" },
  };
}
