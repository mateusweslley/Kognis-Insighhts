import { createElement, type ReactNode } from "react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  vi.stubGlobal("React", React);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

vi.mock("recharts", async () => {
  const React = await import("react");
  const wrapper = ({ children }: { children?: unknown }) =>
    React.createElement("div", null, children as React.ReactNode);
  const ResponsiveContainer = ({ children }: { children?: unknown }) =>
    React.createElement("div", { "data-chart": "true" }, children as React.ReactNode);
  const Tooltip = ({
    formatter,
  }: {
    formatter?: (
      value: number,
      name: string,
      item: { payload?: { pct?: number } },
    ) => [ReactNode, ReactNode];
  }) => {
    if (!formatter) return null;
    const [value] = formatter(2, "count", { payload: { pct: 0.5 } });
    return React.createElement("span", null, String(value));
  };

  return {
    Bar: wrapper,
    BarChart: wrapper,
    CartesianGrid: wrapper,
    Cell: wrapper,
    Line: wrapper,
    LineChart: wrapper,
    Pie: wrapper,
    PieChart: wrapper,
    ResponsiveContainer,
    Tooltip,
    XAxis: wrapper,
    YAxis: wrapper,
  };
});

import { formatMetricValue, truncateAxisLabel, WidgetRenderer } from "@/components/dashboard/widget-renderer";
import type { MetricResult } from "@/lib/dashboard-metric-resolver";

const distribution: MetricResult = {
  kind: "distribution",
  labels: ["Sim", "Não"],
  values: [2, 0],
  percentages: [1, 0],
  total: 2,
  emptyMessage: "Ainda não há respostas para esta pergunta",
};

describe("WidgetRenderer distribution", () => {
  it("barras ranqueadas exibem contagem e percentual sem depender de tooltip", () => {
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric: distribution, visualization: "bar" }),
    );

    expect(markup).toContain("Sim");
    expect(markup).toContain("2 · 100%");
    expect(markup).toContain("0 · 0%");
    expect(markup).not.toContain("data-chart");
  });

  it("pizza exibe contagem e percentual no tooltip e junto ao gráfico", () => {
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric: distribution, visualization: "pie" }),
    );

    expect(markup).toContain("2 (50%)");
    expect(markup).toContain("100%");
    expect(markup).toContain("0%");
  });

  it("mostra quantidade e percentual na tabela", () => {
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric: distribution, visualization: "table" }),
    );

    expect(markup).toContain("Quantidade");
    expect(markup).toContain("Percentual");
    expect(markup).toContain("Sim");
    expect(markup).toContain("100%");
    expect(markup).toContain("Não");
    expect(markup).toContain("0%");
  });

  it("mostra o estado vazio e alternativas zeradas sem renderizar gráfico", () => {
    const noResponses: MetricResult = {
      kind: "distribution",
      labels: ["Sim", "Não"],
      values: [0, 0],
      percentages: [0, 0],
      total: 0,
      emptyMessage: "Ainda não há respostas para esta pergunta",
    };
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric: noResponses, visualization: "bar" }),
    );

    expect(markup).toContain("Ainda não há respostas para esta pergunta");
    expect(markup).toContain("Sim");
    expect(markup).toContain("Não");
    expect(markup).toContain("0%");
    expect(markup).not.toContain("data-chart");
  });
});

describe("formatMetricValue", () => {
  it("não expõe média crua com muitas casas decimais", () => {
    expect(formatMetricValue(4.107142857142857)).toBe("4,11");
  });
});

describe("truncateAxisLabel", () => {
  it("encurta rótulos longos do eixo X sem tocar nos curtos", () => {
    expect(truncateAxisLabel("Tempo de espera")).toBe("Tempo de espe…");
    expect(truncateAxisLabel("Comida")).toBe("Comida");
    expect(truncateAxisLabel("19 de dezembro", 12)).toBe("19 de dezem…");
  });
});

describe("WidgetRenderer KPI rico", () => {
  it("NPS mostra faixas, média e leitura sem repetir o título do widget", () => {
    const metric: MetricResult = {
      kind: "kpi",
      value: 36,
      label: "NPS",
      format: "balance",
      detail: "Média 8,2/10 · leitura boa",
      interpretation: "Mais promotores do que detratores.",
      segments: [
        { label: "Promotores 9–10", count: 8, percent: 57, tone: "success" },
        { label: "Neutros 7–8", count: 3, percent: 21, tone: "warning" },
        { label: "Detratores 0–6", count: 3, percent: 21, tone: "danger" },
      ],
      sampleSize: 14,
      confidenceLabel: "Baixa",
      periodLabel: "Todo o período",
    };
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric, visualization: "kpi", metricType: "nps" }),
    );
    expect(markup).toContain("+36");
    expect(markup).toContain("Promotores 9–10");
    expect(markup).toContain("57%");
    expect(markup).toContain("Média 8,2/10");
    expect(markup).toContain("n=14 · confiança baixa");
    expect(markup).not.toContain("Análise</p>");
  });

  it("quantidade de respostas mostra evolução, comparação e contexto", () => {
    const metric: MetricResult = {
      kind: "kpi",
      value: 14,
      label: "Quantidade de respostas",
      unit: "respostas recebidas",
      detail: "De 01 de out. de 2026 a 14 de out. de 2026",
      comparison: "9 nos últimos 7 dias da série · +4 (+80%) vs. 7 dias anteriores",
      sparkline: [
        { period: "2026-10-13", value: 2 },
        { period: "2026-10-14", value: 3 },
      ],
      sampleSize: 14,
      confidenceLabel: "Baixa",
    };
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric, visualization: "kpi", metricType: "response_count" }),
    );
    expect(markup).toContain("respostas recebidas");
    expect(markup).toContain("respostas por dia");
    expect(markup).toContain("+80%");
  });
});

describe("WidgetRenderer comentários truncados", () => {
  it("indica quantos comentários estão visíveis e oferece ver mais", () => {
    const metric: MetricResult = {
      kind: "comments",
      items: Array.from({ length: 21 }, (_, i) => ({
        text: `comentário ${i}`,
        createdAt: "2026-10-14T12:00:00.000Z",
      })),
      sampleSize: 21,
      confidenceLabel: "Baixa",
      insight: "21 comentários para leitura qualitativa.",
    };
    const markup = renderToStaticMarkup(
      createElement(WidgetRenderer, { metric, visualization: "table", metricType: "recent_comments" }),
    );
    expect(markup).toContain("Mostrando 8 de 21 comentários");
    expect(markup).toContain("Ver mais comentários");
  });
});
