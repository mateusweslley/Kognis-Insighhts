import { describe, expect, it } from "vitest";

import {
  calculateDashboardInsights,
  classifyConfidence,
  classifyHealth,
} from "@/lib/metrics/dashboard-insights";
import type { SurveyResponse } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

const startMs = Date.parse("2026-12-01T00:00:00.000Z");
const endMs = Date.parse("2026-12-31T00:00:00.000Z");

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

function response(id: number, rating: number, cause = "Comida", back = "Sim", comment?: string): SurveyResponse {
  return {
    id: `response-${id}`,
    survey_id: "survey-1",
    created_at: new Date(startMs + id * 60_000).toISOString(),
    answers: {
      mode: "dynamic",
      answers: { rating, cause, return: back, ...(comment ? { comment } : {}) },
    },
  };
}

function insights(responses: SurveyResponse[]) {
  return calculateDashboardInsights({
    startMs,
    endMs,
    datasets: [{ surveyId: "survey-1", questions, responses }],
    primaryQuestionIdBySurvey: new Map([["survey-1", "rating"]]),
    hasCompatiblePrimary: true,
    couponCampaigns: [{ id: "campaign-1", status: "active", maxClaimsTotal: 200 }],
    couponClaims: [
      { campaignId: "campaign-1", status: "issued", issuedAt: "2026-12-10T12:00:00.000Z", redeemedAt: null },
      { campaignId: "campaign-1", status: "redeemed", issuedAt: "2026-12-11T12:00:00.000Z", redeemedAt: "2026-12-20T12:00:00.000Z" },
      { campaignId: "other", status: "issued", issuedAt: "2026-12-11T12:00:00.000Z", redeemedAt: null },
    ],
  });
}

describe("dashboard insights rules", () => {
  it("classifies confidence by RB04 thresholds", () => {
    expect(classifyConfidence(9).level).toBe("insufficient");
    expect(classifyConfidence(10).level).toBe("low");
    expect(classifyConfidence(30).level).toBe("moderate");
    expect(classifyConfidence(100).level).toBe("high");
  });

  it("classifies health by balance and hides judgement with insufficient sample", () => {
    expect(classifyHealth(60, classifyConfidence(30))).toBe("Excelente");
    expect(classifyHealth(40, classifyConfidence(30))).toBe("Boa");
    expect(classifyHealth(10, classifyConfidence(30))).toBe("Regular");
    expect(classifyHealth(9, classifyConfidence(30))).toBe("Atenção necessária");
    expect(classifyHealth(90, classifyConfidence(9))).toBe("Aguardando dados");
  });

  it("does not invent a conclusion with fewer than 10 valid ratings", () => {
    const result = insights([response(1, 5), response(2, 5)]);
    expect(result.health).toBe("Aguardando dados");
    expect(result.confidence.label).toBe("Insuficiente");
    expect(result.insight.title).toContain("ouvindo a casa");
  });

  it("calculates balance, distribution, cause, return intention, alerts and coupons", () => {
    const responses = [
      ...Array.from({ length: 14 }, (_, index) => response(index + 1, 5, "Comida", "Sim")),
      ...Array.from({ length: 6 }, (_, index) => response(index + 20, 4, "Atendimento", "Sim")),
      ...Array.from({ length: 4 }, (_, index) => response(index + 30, 3, "Atendimento", "Talvez")),
      response(40, 2, "Tempo de espera", "Não", "Demorou muito"),
      response(41, 1, "Tempo de espera", "Não", "Fila enorme"),
      response(42, 2, "Tempo de espera", "Talvez"),
      response(43, 2, "Atendimento", "Não"),
    ];
    const result = insights(responses);

    expect(result.sampleSize).toBe(28);
    expect(result.balance).toBeCloseTo(((20 - 4) / 28) * 100);
    expect(result.health).toBe("Boa");
    expect(result.confidence.label).toBe("Baixa");
    expect(result.distribution.find((item) => item.rating === 5)?.count).toBe(14);
    expect(result.mainCause?.label).toBe("Comida");
    expect(result.riskCause?.label).toBe("Tempo de espera");
    expect(result.insight.title).toContain("Tempo de espera");
    expect(result.returnIntention.yesPercent).toBeCloseTo((20 / 28) * 100);
    expect(result.alerts).toHaveLength(4);
    expect(result.recentComments[0]?.comment).toBeTruthy();
    expect(result.evolution.length).toBeGreaterThan(0);
    expect(result.coupons).toMatchObject({
      status: "value",
      issuedInPeriod: 2,
      redeemedInPeriod: 1,
      activeCapTotal: 200,
      activeIssuedTotal: 2,
    });
  });
  it("buckets late local responses on their Fortaleza calendar day", () => {
    const late = response(99, 5); late.created_at = "2026-12-19T20:07:00-03:00";
    const result = calculateDashboardInsights({ startMs: Date.parse("2026-12-19T03:00:00Z"), endMs: Date.parse("2026-12-20T03:00:00Z"), datasets:[{surveyId:"survey-1",questions,responses:[late]}], primaryQuestionIdBySurvey:new Map([["survey-1","rating"]]), hasCompatiblePrimary:true });
    expect(result.evolution).toEqual([expect.objectContaining({ label:"19/12", responses:1 })]);
  });
});
