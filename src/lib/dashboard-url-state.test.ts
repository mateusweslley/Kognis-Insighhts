import { describe, expect, it } from "vitest";

import {
  buildDashboardPeriodQuery,
  buildDeepAnalysisQuery,
  countActiveDeepAnalysisFilters,
  deepAnalysisSummaryText,
  evolutionAxisLabels,
  normalizeDeepAnalysisFilters,
  parseDashboardPeriodUrlState,
  parseDeepAnalysisUrlState,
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
      .toMatchObject({ preset: "30", filters: { rating: "all" } });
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
