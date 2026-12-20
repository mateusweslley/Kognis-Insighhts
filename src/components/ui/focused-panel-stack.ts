/**
 * Pilha global de painéis focados abertos. Somente o painel do topo
 * responde a Esc/Tab e ao clique no fundo, para que fechar um painel
 * aninhado (ex.: Editar pergunta) não feche também o workspace que
 * está embaixo dele.
 */
const openPanelStack: Array<{ panelId: string; layer: number }> = [];

export function registerFocusedPanel(panelId: string, layer = 50): () => void {
  if (!openPanelStack.some((entry) => entry.panelId === panelId)) {
    openPanelStack.push({ panelId, layer });
  }
  return () => {
    const index = openPanelStack.findIndex((entry) => entry.panelId === panelId);
    if (index >= 0) openPanelStack.splice(index, 1);
  };
}

export function isTopFocusedPanel(panelId: string): boolean {
  // Maior layer vence; em empate, o último aberto é o topo. Isso mantém a
  // ordem correta mesmo se pai e filho montarem já abertos no mesmo commit.
  let top: { panelId: string; layer: number } | undefined;
  for (const entry of openPanelStack) {
    if (!top || entry.layer >= top.layer) top = entry;
  }
  return top?.panelId === panelId;
}

export function openFocusedPanelCount(): number {
  return openPanelStack.length;
}
