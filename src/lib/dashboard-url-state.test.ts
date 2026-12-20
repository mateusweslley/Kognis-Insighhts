import { describe, expect, it } from "vitest";

import {
  buildDashboardPeriodQuery,
  buildDeepAnalysisQuery,
  countActiveDeepAnalysisFilters,
  customPeriodError,
  deepAnalysisSummaryText,
  evolutionAxisLabels,
  normalizeDeepAnalysisFilters,
  parseDashboardPeriodUrlState,
  parseDeepAnalysisUrlState,
  syncDashboardPeriodUrlState,
  syncDeepAnalysisUrlState,
} from "@/lib/dashboard-url-state";

const today = "2026-12-19";

describe("dashboard URL state", () => {
  it("preserves a custom period between overview and deep analysis", () => {
    const state = parseDeepAnalysisUrlState(
      "preset=custom&start=2026-12-01&end=2026-12-10&rating=low&q=demora",
      today,
    );

    expect(buildDashboardPeriodQuery(state)).toBe("preset=custom&start=2026-12-01&end=2026-12-10");
    expect(parseDashboardPeriodUrlState(buildDashboardPeriodQuery(state), today)).toEqual({
      preset: "custom",
      customStart: "2026-12-01",
      customEnd: "2026-12-10",
    });
    expect(buildDeepAnalysisQuery(state)).toBe(
      "preset=custom&start=2026-12-01&end=2026-12-10&rating=low&q=demora",
    );
  });

  it("restores each filter state from a history entry and canonicalizes invalid values", () => {
    const previous = parseDeepAnalysisUrlState("preset=today&rating=low", today);
    const next = parseDeepAnalysisUrlState("preset=7&survey=s1&cause=Comida&return=no&sort=worst", today);

    expect(buildDeepAnalysisQuery(previous)).toBe("preset=today&rating=low");
    expect(buildDeepAnalysisQuery(next)).toBe("preset=7&survey=s1&cause=Comida&return=no&sort=worst");
    expect(parseDeepAnalysisUrlState("preset=custom&start=2026-02-31&end=2026-12-01&rating=99", today))
      .toMatchObject({ preset: "custom", filters: { rating: "all" } });
  });

  it("keeps an invalid custom period visible and recoverable instead of silently using 30 days", () => {
    const inverted = parseDeepAnalysisUrlState("preset=custom&start=2026-12-20&end=2026-12-19", today);

    expect(inverted).toMatchObject({ preset: "custom", customStart: "2026-12-20", customEnd: "2026-12-19" });
    expect(buildDeepAnalysisQuery(inverted)).toBe("preset=custom&start=2026-12-20&end=2026-12-19");
    expect(customPeriodError(inverted, today)).toContain("data inicial está depois da final");
    expect(customPeriodError(parseDashboardPeriodUrlState("preset=custom&start=2025-01-01&end=2026-12-19", today), today))
      .toContain("máximo é 366 dias");
    expect(customPeriodError(parseDashboardPeriodUrlState("preset=custom&start=2026-12-01&end=2026-12-19", today), today))
      .toBeNull();
  });

  it("syncs the exact back/forward/clear/90/overview/back sequence from the URL", () => {
    // causa+nota -> voltar -> avançar -> limpar -> 90 dias
    let state = parseDeepAnalysisUrlState("preset=30&rating=low&cause=Tempo+de+espera", today);
    state = syncDeepAnalysisUrlState(state, "?preset=30&cause=Tempo+de+espera", today);
    expect(buildDeepAnalysisQuery(state)).toBe("preset=30&cause=Tempo+de+espera");
    state = syncDeepAnalysisUrlState(state, "?preset=30&rating=low&cause=Tempo+de+espera", today);
    expect(state.filters).toMatchObject({ rating: "low", cause: "Tempo de espera" });
    state = syncDeepAnalysisUrlState(state, "?preset=30", today);
    expect(countActiveDeepAnalysisFilters(state.filters)).toBe(0);
    state = syncDeepAnalysisUrlState(state, "?preset=90", today);
    expect(state.preset).toBe("90");

    // Voltar à Visão geral preserva 90; voltar do navegador remonta a análise
    // possivelmente com estado antigo (30 + causa) — a URL manda.
    const overview = syncDashboardPeriodUrlState(
      parseDashboardPeriodUrlState("preset=30", today),
      `?${buildDashboardPeriodQuery(state)}`,
      today,
    );
    expect(overview.preset).toBe("90");
    const staleRemount = parseDeepAnalysisUrlState("preset=30&cause=Tempo+de+espera", today);
    const restored = syncDeepAnalysisUrlState(staleRemount, "?preset=90", today);
    expect(restored.preset).toBe("90");
    expect(restored.filters.cause).toBeNull();
    expect(buildDeepAnalysisQuery(restored)).toBe("preset=90");
  });

  it("does not count survey or cause values that are not available", () => {
    const filters = parseDeepAnalysisUrlState("survey=missing&cause=Inexistente&rating=low", today).filters;
    const normalized = normalizeDeepAnalysisFilters(
      filters,
      [{ id: "survey-1" }],
      [{ label: "Comida" }],
    );

    expect(normalized).toMatchObject({ surveyId: null, cause: null, rating: "low" });
    expect(countActiveDeepAnalysisFilters(normalized)).toBe(1);
  });

  it("shows a single evolution label for one day or equal endpoints", () => {
    expect(evolutionAxisLabels([{ label: "19/12" }])).toEqual(["19/12"]);
    expect(evolutionAxisLabels([{ label: "19/12" }, { label: "19/12" }])).toEqual(["19/12"]);
    expect(evolutionAxisLabels([{ label: "13/12" }, { label: "19/12" }])).toEqual(["13/12", "19/12"]);
    expect(evolutionAxisLabels([])).toEqual([]);
  });

  it("never leaves a loading summary in the error state and labels stale data", () => {
    expect(deepAnalysisSummaryText({ state: "error", sampleSize: null, confidenceLabel: null, isStale: false }))
      .toBe("Recorte indisponível no momento.");
    expect(deepAnalysisSummaryText({ state: "loading", sampleSize: 26, confidenceLabel: "Baixa", isStale: true }))
      .toContain("mostrando recorte anterior com 26 respostas");
    expect(deepAnalysisSummaryText({ state: "error", sampleSize: 26, confidenceLabel: "Baixa", isStale: true }))
      .toContain("Não foi possível atualizar");
  });
});
