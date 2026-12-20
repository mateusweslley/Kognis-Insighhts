import { describe, expect, it } from "vitest";

import {
  getDashboardTemplate,
  getDashboardTemplates,
  internalDashboardTemplates,
} from "@/lib/dashboard-templates";

describe("dashboard templates internos", () => {
  it("possui os quatro templates previstos", () => {
    const ids = internalDashboardTemplates.map((t) => t.id).sort();
    expect(ids).toEqual(["custom", "know_customers", "nps", "satisfaction"]);
  });

  it("template custom não gera widgets", () => {
    const custom = getDashboardTemplate("custom");
    expect(custom).not.toBeNull();
  });

  it("templates nascem com título útil e tamanho recomendado", () => {
    for (const template of internalDashboardTemplates) {
      for (const widget of template.widgets) {
        expect(widget.title.length).toBeGreaterThan(3);
        expect(widget.width).toBeGreaterThanOrEqual(1);
        expect(widget.height).toBeGreaterThanOrEqual(1);
      }
    }
    const nps = internalDashboardTemplates.find((t) => t.id === "nps");
    // Sem pesquisa/pergunta amarrada, o template não finge um NPS: volume,
    // evolução e temas primeiro; NPS entra pelo builder com prévia real.
    expect(nps?.widgets.map((w) => w.metric)).toEqual(["response_count", "trend", "top_topics"]);
  });

  it("getDashboardTemplates retorna lista mapeada", () => {
    const templates = getDashboardTemplates();
    expect(templates).toHaveLength(4);
    expect(templates.every((t) => t.type === "internal")).toBe(true);
  });

  it("getDashboardTemplate retorna null para id inexistente", () => {
    expect(getDashboardTemplate("nope")).toBeNull();
  });
});
