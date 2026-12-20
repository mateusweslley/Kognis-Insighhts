import { describe, expect, it } from "vitest";

import {
  calculateDeepAnalysis,
  deepAnalysisToCsv,
  parseDeepAnalysisFilters,
  type DeepAnalysisFilters,
} from "@/lib/metrics/deep-analysis";
import type { SurveyResponse } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

const previousStartMs = Date.parse("2026-11-01T03:00:00.000Z");
const startMs = Date.parse("2026-12-01T03:00:00.000Z");
const endMs = Date.parse("2026-12-31T03:00:00.000Z");

function question(id: string, type: SurveyQuestion["type"], title: string, options: string[] = []): SurveyQuestion {
  return {
    id,
    survey_id: "survey-1",
    type,
    title,
    description: null,
    required: true,
    position: 1,
    options,
    topic: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

const questions = [
  question("rating", "rating", "Como foi sua experiência hoje?"),
  question("cause", "single_choice", "O que mais pesou na sua nota?", ["Comida", "Atendimento", "Tempo de espera"]),
  question("return", "single_choice", "Você voltaria aqui?", ["Sim", "Talvez", "Não"]),
  question("comment", "long_text", "Quer deixar um comentário rápido?"),
];

function response(
  id: string,
  createdAt: string,
  rating: number,
  cause = "Comida",
  back = "Sim",
  comment?: string,
): SurveyResponse {
  return {
    id,
    survey_id: "survey-1",
    created_at: createdAt,
    answers: {
      mode: "dynamic",
      answers: { rating, cause, return: back, ...(comment ? { comment } : {}) },
    },
  };
}

function at(day: number, month = 12) {
  return `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T15:00:00.000Z`;
}

const current = [
  ...Array.from({ length: 12 }, (_, index) => response(`c5-${index}`, at(2 + index), 5, "Comida", "Sim", index === 0 ? "Comida excelente" : undefined)),
  ...Array.from({ length: 6 }, (_, index) => response(`c4-${index}`, at(14 + index), 4, "Atendimento", "Sim")),
  ...Array.from({ length: 4 }, (_, index) => response(`c3-${index}`, at(20 + index), 3, "Atendimento", "Talvez")),
  response("c2-a", at(24), 2, "Tempo de espera", "Não", "Demora absurda na fila"),
  response("c1-a", at(25), 1, "Tempo de espera", "Não", "Muita demora e ninguém avisou"),
  response("c2-b", at(26), 2, "Tempo de espera", "Talvez", "Demorou quase 40 minutos"),
  response("c2-c", at(27), 2, "Atendimento", "Não", "Pedido veio trocado"),
];

const previous = [
  ...Array.from({ length: 8 }, (_, index) => response(`p5-${index}`, at(2 + index, 11), 5, "Comida", "Sim")),
  ...Array.from({ length: 4 }, (_, index) => response(`p4-${index}`, at(10 + index, 11), 4, "Atendimento", "Sim")),
  ...Array.from({ length: 4 }, (_, index) => response(`p3-${index}`, at(14 + index, 11), 3, "Atendimento", "Talvez")),
  ...Array.from({ length: 4 }, (_, index) => response(`p2-${index}`, at(18 + index, 11), 2, "Tempo de espera", "Não")),
];

function analyze(filters: Partial<DeepAnalysisFilters> = {}) {
  return calculateDeepAnalysis({
    startMs,
    endMs,
    previousStartMs,
    previousEndMs: startMs,
    datasets: [{ surveyId: "survey-1", surveyTitle: "Experiência", questions, responses: [...previous, ...current] }],
    primaryQuestionIdBySurvey: new Map([["survey-1", "rating"]]),
    filters: {
      surveyId: null,
      rating: "all",
      cause: null,
      returnAnswer: "all",
      search: "",
      commentSort: "recent",
      ...filters,
    },
  });
}

describe("deep analysis", () => {
  it("combines rating, cause, return and accent-insensitive comment search", () => {
    const result = analyze({ rating: "low", cause: "Tempo de espera", returnAnswer: "no", search: "demora" });
    expect(result.current.sampleSize).toBe(2);
    expect(result.comments.map((comment) => comment.responseId)).toEqual(["c1-a", "c2-a"]);
    expect(result.current.confidence.level).toBe("insufficient");
    expect(result.insight.title).toContain("pequeno");
  });

  it("calculates cause by rating and return, plus return by rating band", () => {
    const result = analyze();
    const wait = result.causes.find((cause) => cause.label === "Tempo de espera");
    expect(wait).toMatchObject({ count: 3, lowRatingCount: 3, returnYes: 0, returnMaybe: 1, returnNo: 2 });
    expect(wait?.distribution).toEqual({ 1: 1, 2: 2, 3: 0, 4: 0, 5: 0 });
    expect(result.returnByRatingBand.find((band) => band.band === "low")).toMatchObject({
      count: 4,
      yes: 0,
      maybe: 1,
      no: 3,
      yesPercent: 0,
    });
    expect(result.distribution.find((item) => item.rating === 5)?.count).toBe(12);
    expect(result.evolution.reduce((sum, point) => sum + point.responses, 0)).toBe(26);
  });

  it("compares equivalent previous period only when both samples are conclusive", () => {
    const result = analyze();
    expect(result.current.sampleSize).toBe(26);
    expect(result.previous.sampleSize).toBe(20);
    expect(result.comparison.conclusive).toBe(true);
    expect(result.comparison.sampleDelta).toBe(6);
    expect(result.comparison.balanceDelta).toBeGreaterThan(0);

    const small = analyze({ cause: "Tempo de espera" });
    expect(small.comparison.conclusive).toBe(false);
    expect(small.comparison.message).toContain("menos de 10");
  });

  it("sorts comments by worst rating and exports only the filtered cut", () => {
    const result = analyze({ rating: "low", commentSort: "worst" });
    expect(result.comments[0]).toMatchObject({ responseId: "c1-a", rating: 1 });
    const csv = deepAnalysisToCsv(result);
    expect(csv).toContain('"nota"');
    expect(csv).toContain('"Muita demora e ninguém avisou"');
    expect(csv).not.toContain("Comida excelente");
    expect(csv).not.toContain("email");
  });

  it("normalizes unavailable survey and cause filters instead of zeroing the cut", () => {
    const result = analyze({ surveyId: "missing-survey", cause: "Causa inexistente" });

    expect(result.filters).toMatchObject({ surveyId: null, cause: null });
    expect(result.current.sampleSize).toBe(26);
    expect(result.csvRows).toHaveLength(26);
  });

  it("keeps the CSV header and excludes contact data", () => {
    const csv = deepAnalysisToCsv(analyze({ rating: "low" }));
    const lines = csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");

    expect(lines[0]).toBe('"data";"pesquisa";"nota";"causa";"voltaria";"comentario"');
    expect(lines).toHaveLength(5);
    expect(csv).not.toContain("contato");
    expect(csv).not.toContain("@");
  });

  it("parses shareable query filters safely", () => {
    const filters = parseDeepAnalysisFilters(new URLSearchParams("survey=s1&rating=low&cause=Tempo+de+espera&return=no&q=demora&sort=worst"));
    expect(filters).toEqual({
      surveyId: "s1",
      rating: "low",
      cause: "Tempo de espera",
      returnAnswer: "no",
      search: "demora",
      commentSort: "worst",
    });
    expect(parseDeepAnalysisFilters(new URLSearchParams("rating=99&return=maybe2")).rating).toBe("all");
  });
});
