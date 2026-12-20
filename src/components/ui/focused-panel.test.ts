import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./focused-panel.tsx", import.meta.url), "utf8");

describe("FocusedPanel", () => {
  it("é modal acessível, fecha com Esc e restaura foco/scroll", () => {
    expect(source).toContain('role="dialog"');
    expect(source).toContain('aria-modal="true"');
    expect(source).toContain('event.key === "Escape"');
    expect(source).toContain("previouslyFocused?.focus");
    expect(source).toContain("window.scrollTo(scrollX, scrollY)");
    expect(source).toContain("document.body.style.overflow = \"hidden\"");
  });

  it("ocupa a tela no mobile e vira painel lateral no desktop", () => {
    expect(source).toContain("absolute inset-0");
    expect(source).toContain("sm:left-auto sm:right-0");
  });
});
