import { describe, expect, it } from "vitest";

import {
  dashboardSelectLabels,
  displayWidgetTitle,
  metricTone,
  recommendedWidgetSize,
  widgetSizeFromDimensions,
  widgetSizeWarning,
} from "@/lib/dashboard-widget-presentation";

describe("tamanhos recomendados de widget", () => {
  it("KPI rico (NPS/respostas) recomenda Padrão, não card vazio", () => {
    expect(recommendedWidgetSize("nps", "kpi").id).toBe("standard");
    expect(recommendedWidgetSize("response_count", "kpi").id).toBe("standard");
  });

  it("gráfico e distribuição recomendam Amplo; comentários, Alto", () => {
    expect(recommendedWidgetSize("trend", "line").id).toBe("wide");
    expect(recommendedWidgetSize("distribution", "bar").id).toBe("wide");
    expect(recommendedWidgetSize("recent_comments", "table").id).toBe("tall");
  });

  it("avisa tamanho apertado e tamanho vazio", () => {
    expect(widgetSizeWarning("distribution", "bar", widgetSizeFromDimensions(1, 1))).toContain(
      "apertado",
    );
    expect(widgetSizeWarning("median", "kpi", widgetSizeFromDimensions(2, 2))).toContain("vazio");
    expect(widgetSizeWarning("nps", "kpi", recommendedWidgetSize("nps", "kpi"))).toBeNull();
  });

  it("widget antigo 1×1 continua mapeando para Compacto", () => {
    expect(widgetSizeFromDimensions(1, 1).id).toBe("compact");
  });
});

describe("cor semântica", () => {
  it("NPS/saldo e percentuais usam a mesma leitura da Visão geral", () => {
    expect(metricTone("nps", 36)).toBe("warning");
    expect(metricTone("nps", 72)).toBe("success");
    expect(metricTone("nps", -5)).toBe("danger");
    expect(metricTone("detractors_percent", 8)).toBe("success");
    expect(metricTone("response_count", 14)).toBe("brand");
    expect(metricTone("nps", null)).toBe("neutral");
  });
});

describe("títulos legados e dashboards homônimos", () => {
  it("título genérico vira nome semântico; título útil é preservado", () => {
    expect(displayWidgetTitle("metricas", "nps")).toBe("NPS");
    expect(displayWidgetTitle("Análise", "average")).toBe("Média");
    expect(displayWidgetTitle("comentarios", "recent_comments")).toBe("Comentários recentes");
    expect(displayWidgetTitle("Opção", "distribution")).toBe("Distribuição");
    expect(displayWidgetTitle("Satisfação da entrega", "average")).toBe("Satisfação da entrega");
  });

  it("dashboards homônimos ganham data de criação no seletor", () => {
    expect(dashboardSelectLabels([
      { name: "Satisfação do cliente", created_at: "2026-10-01T12:00:00.000Z" },
      { name: "Satisfação do cliente", created_at: "2026-10-15T12:00:00.000Z" },
      { name: "Meu dashboard", created_at: "2026-10-20T12:00:00.000Z" },
    ])).toEqual([
      "Satisfação do cliente · criado em 01/10/2026",
      "Satisfação do cliente · criado em 15/10/2026",
      "Meu dashboard",
    ]);
  });
});
