import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DashboardKpiPanel, KpiCard, loadDashboardKpiSnapshot } from "@/components/dashboard/dashboard-kpi-panel";
import type { DashboardKpiSnapshot } from "@/lib/dashboard-kpi-snapshot";
import { resolveDashboardPeriod } from "@/lib/dashboard-period";
import { calculateDashboardKpis } from "@/lib/metrics/dashboard-kpis";

const asOf = "2026-10-18T12:00:00.000Z";

function makeSnapshot(): DashboardKpiSnapshot {
  const surveys = [{ id: "survey-1", status: "active" as const }];
  const input = {
    asOf,
    surveys,
    primaryQuestionIdBySurvey: new Map<string, string | null>([["survey-1", null]]),
    datasets: [],
  };
  const period = resolveDashboardPeriod({ preset: "30", reference: new Date(asOf) });
  return { period, kpis: calculateDashboardKpis({ ...input, range: period }), primaryQuestionConfigurationUnavailable: false };
}

describe("dashboard KPI presentation", () => {
  it("offers presets and a custom period", () => {
    const markup = renderToStaticMarkup(createElement(DashboardKpiPanel));

    expect(markup).toContain("Últimos 7 dias");
    expect(markup).toContain("Últimos 30 dias");
    expect(markup).toContain("Últimos 90 dias");
    expect(markup).toContain("Hoje"); expect(markup).toContain("Esta semana"); expect(markup).toContain("Personalizado"); expect(markup).toContain("Carregando…");
  });

  it("applies a custom period received in the URL and carries it to deep analysis", () => {
    const markup = renderToStaticMarkup(createElement(DashboardKpiPanel, {
      initialQuery: "preset=custom&start=2026-12-01&end=2026-12-10",
    }));

    expect(markup).toContain('value="2026-12-01"');
    expect(markup).toContain('value="2026-12-10"');
    expect(markup).toContain("/dashboard/analise-profunda?preset=custom&amp;start=2026-12-01&amp;end=2026-12-10");
  });

  it("uses local calendar boundaries for the selected period", () => {
    const snapshot = makeSnapshot();
    expect(snapshot.period.start).toBe("2026-09-19T03:00:00.000Z");
    expect(snapshot.kpis.activeSurveys).toEqual({ status: "value", value: 1 });
  });

  it("shares a single in-flight API request per period query", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => makeSnapshot(),
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const [first, second] = await Promise.all([
        loadDashboardKpiSnapshot(),
        loadDashboardKpiSnapshot(),
      ]);
      expect(first).toBe(second);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith("/api/dashboard/kpis?preset=30", { cache: "no-store" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows a configuration prompt instead of an invented rating", () => {
    const markup = renderToStaticMarkup(createElement(KpiCard, {
      title: "Avaliação média",
      value: { status: "no_data", reason: "no_primary_question_configured" },
      format: "rating",
    }));

    expect(markup).toContain("Configure uma pergunta principal de avaliação de 1 a 5.");
    expect(markup).not.toContain("0/5");
  });

  it("distinguishes valid rating results from missing values and source errors", () => {
    const emptyMarkup = renderToStaticMarkup(createElement(KpiCard, {
      title: "Percepção positiva",
      value: { status: "no_data", reason: "no_valid_ratings" },
      format: "percent",
    }));
    const errorMarkup = renderToStaticMarkup(createElement(KpiCard, {
      title: "Respostas recebidas",
      value: { status: "error" },
      format: "count",
    }));
    const valueMarkup = renderToStaticMarkup(createElement(KpiCard, {
      title: "Percepção positiva",
      value: { status: "value", value: 66.666 },
      comparison: { status: "value", deltaAbsolute: 10, deltaPercent: 17.6 },
      format: "percent",
    }));

    expect(emptyMarkup).toContain("Sem avaliações válidas neste período.");
    expect(errorMarkup).toContain("Não foi possível carregar este indicador.");
    expect(valueMarkup).toContain("66,7%");
    expect(valueMarkup).toContain("+10 p.p.");
    expect(valueMarkup).toContain("+17,6%");
  });
});
