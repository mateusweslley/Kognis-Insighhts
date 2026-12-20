import { describe, expect, it } from "vitest";

import {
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
