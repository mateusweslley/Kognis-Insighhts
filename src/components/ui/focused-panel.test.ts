import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  isTopFocusedPanel,
  openFocusedPanelCount,
  registerFocusedPanel,
} from "./focused-panel-stack";

const source = readFileSync(new URL("./focused-panel.tsx", import.meta.url), "utf8");

describe("FocusedPanel", () => {
  it("é modal acessível, fecha com Esc e restaura foco/scroll", () => {
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain('event.key === "Escape"');
    expect(source).toContain("previouslyFocused.focus");
    expect(source).toContain("window.scrollTo(scrollX, scrollY)");
    expect(source).toContain('document.body.style.overflow = "hidden"');
  });

  it("ocupa a tela no mobile e vira painel lateral no desktop", () => {
    expect(source).toContain("absolute inset-0");
    expect(source).toContain("sm:left-auto sm:right-0");
  });

  it("só o painel do topo responde a Esc/Tab e ao fundo", () => {
    expect(source).toContain("if (!isTopFocusedPanel(panelId)) return;");
    expect(source).toContain("isTopFocusedPanel(panelId)) onClose()");
  });
});

describe("pilha de painéis focados", () => {
  it("Esc fecha só o painel superior e mantém o workspace embaixo", () => {
    const closeWorkspace = registerFocusedPanel("workspace", 50);
    const closeQuestion = registerFocusedPanel("editar-pergunta", 70);

    expect(openFocusedPanelCount()).toBe(2);
    expect(isTopFocusedPanel("editar-pergunta")).toBe(true);
    expect(isTopFocusedPanel("workspace")).toBe(false);

    closeQuestion();
    expect(openFocusedPanelCount()).toBe(1);
    expect(isTopFocusedPanel("workspace")).toBe(true);

    closeWorkspace();
    expect(openFocusedPanelCount()).toBe(0);
  });

  it("maior layer é o topo mesmo montando antes do pai", () => {
    const closeChild = registerFocusedPanel("filho", 70);
    const closeParent = registerFocusedPanel("pai", 50);

    expect(isTopFocusedPanel("filho")).toBe(true);
    expect(isTopFocusedPanel("pai")).toBe(false);

    closeChild();
    closeParent();
  });

  it("em empate de layer, o último aberto é o topo", () => {
    const closeFirst = registerFocusedPanel("primeiro", 50);
    const closeSecond = registerFocusedPanel("segundo", 50);

    expect(isTopFocusedPanel("segundo")).toBe(true);
    closeSecond();
    expect(isTopFocusedPanel("primeiro")).toBe(true);
    closeFirst();
  });
});
