import { describe, expect, it } from "vitest";

import { extractResponseData } from "@/lib/metrics/extract";
import { resolveMetric } from "@/lib/dashboard-metric-resolver";
import type { DashboardWidget } from "@/types/dashboard";
import type { SurveyQuestion } from "@/types/survey-question";
import type { SurveyResponse } from "@/types/response";

function makeQuestion(overrides: Partial<SurveyQuestion>): SurveyQuestion {
  return {
    id: "q1",
    survey_id: "s1",
    type: "rating",
    title: "Nota",
    description: null,
    required: false,
    position: 1,
    options: [],
    topic: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

function makeWidget(overrides: Partial<DashboardWidget>): DashboardWidget {
  return {
    id: "w1",
    dashboard_id: "d1",
    title: "Métrica",
    survey_id: "s1",
    question_id: "q1",
    metric: "response_count",
    visualization: "kpi",
    config: {},
    position: 1,
    width: 1,
    height: 1,
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

describe("extractResponseData", () => {
  it("extrai valores dinâmicos por pergunta e tópicos", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating", topic: "Atendimento" })];
    const responses: SurveyResponse[] = [
      {
        id: "r1",
        survey_id: "s1",
        created_at: "2026-01-01T00:00:00.000Z",
        answers: { mode: "dynamic", answers: { q1: 5 } },
      },
      {
        id: "r2",
        survey_id: "s1",
        created_at: "2026-01-02T00:00:00.000Z",
        answers: { mode: "dynamic", answers: { q1: 4 } },
      },
    ];

    const data = extractResponseData(responses, questions);

    expect(data.totalResponses).toBe(2);
    expect(data.valuesByQuestion.get("q1")).toEqual([5, 4]);
    expect(data.topicByQuestion.get("q1")).toBe("Atendimento");
  });

  it("extrai rating legado sem tópico", () => {
    const responses: SurveyResponse[] = [
      {
        id: "r1",
        survey_id: "s1",
        created_at: "2026-01-01T00:00:00.000Z",
        answers: { name: "Maria", rating: 4 },
      },
    ];

    const data = extractResponseData(responses, []);

    expect(data.legacyRatings).toEqual([4]);
    expect(data.totalResponses).toBe(1);
  });

  it("ignora valores vazios e valores incompatíveis com o tipo/escala da pergunta", () => {
    const questions = [
      makeQuestion({ id: "rating", type: "rating" }),
      makeQuestion({ id: "rating10", type: "rating_10" }),
      makeQuestion({ id: "text", type: "short_text" }),
    ];
    const responses = [
      {
        id: "r1",
        survey_id: "s1",
        created_at: "2026-01-01T00:00:00.000Z",
        answers: {
          mode: "dynamic",
          answers: {
            rating: "4",
            rating10: "0",
            text: "  ",
          },
        },
      },
      {
        id: "r2",
        survey_id: "s1",
        created_at: "2026-01-02T00:00:00.000Z",
        answers: {
          mode: "dynamic",
          answers: {
            rating: "0x4",
            rating10: "4e0",
            text: "",
          },
        },
      },
    ] as unknown as SurveyResponse[];

    const data = extractResponseData(responses, questions);

    expect(data.valuesByQuestion.get("rating")).toEqual(["4"]);
    expect(data.valuesByQuestion.get("rating10")).toEqual(["0"]);
    expect(data.valuesByQuestion.has("text")).toBe(false);
    expect(data.totalResponses).toBe(1);
    expect(data.timestamps).toEqual(["2026-01-01T00:00:00.000Z"]);
  });
});

describe("resolveMetric", () => {
  it("response_count", () => {
    const widget = makeWidget({ metric: "response_count", question_id: null });
    const data = extractResponseData([], []);
    const result = resolveMetric(widget, data, []);

    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") expect(result.value).toBe(0);
  });

  it("average de rating (1-5)", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating" })];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 5 } } },
      { id: "r2", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 3 } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "average", question_id: "q1" });

    const result = resolveMetric(widget, data, questions);
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") expect(result.value).toBe(4);
  });

  it("distribution de single_choice", () => {
    const questions = [
      makeQuestion({ id: "q1", type: "single_choice", options: ["Sim", "Não", "Talvez"] }),
    ];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: "Sim" } } },
      { id: "r2", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: "Sim" } } },
      { id: "r3", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: "Não" } } },
      { id: "r4", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: "Outro" } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "distribution", question_id: "q1", visualization: "pie" });

    const result = resolveMetric(widget, data, questions);
    expect(result.kind).toBe("distribution");
    if (result.kind === "distribution") {
      expect(result.labels).toEqual(["Sim", "Não", "Talvez"]);
      expect(result.values).toEqual([2, 1, 0]);
      expect(result.percentages).toEqual([2 / 3, 1 / 3, 0]);
      expect(result.total).toBe(3);
    }
  });

  it("distribution de rating inclui percentuais para tooltip e tabela", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating" })];
    const responses: SurveyResponse[] = [5, 5, 4, 2].map((rating, index) => ({
      id: `r${index}`,
      survey_id: "s1",
      created_at: "2026-01-01T00:00:00.000Z",
      answers: { mode: "dynamic", answers: { q1: rating } },
    }));
    const result = resolveMetric(
      makeWidget({ metric: "distribution", question_id: "q1", visualization: "bar" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("distribution");
    if (result.kind === "distribution") {
      expect(result.values).toEqual([0, 1, 0, 1, 2]);
      expect(result.percentages).toEqual([0, 0.25, 0, 0.25, 0.5]);
      expect(result.total).toBe(4);
    }
  });

  it("mantém todas as alternativas e zero percentual quando não há respostas válidas", () => {
    const questions = [makeQuestion({ id: "q1", type: "single_choice", options: ["Sim", "Não"] })];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: "Talvez" } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "distribution", question_id: "q1", visualization: "pie" });

    const result = resolveMetric(widget, data, questions);

    expect(result.kind).toBe("distribution");
    if (result.kind === "distribution") {
      expect(result.labels).toEqual(["Sim", "Não"]);
      expect(result.values).toEqual([0, 0]);
      expect(result.percentages).toEqual([0, 0]);
      expect(result.total).toBe(0);
      expect(result.emptyMessage).toBe("Ainda não há respostas para esta pergunta");
    }
  });

  it("top_topics agrupa por tópico", () => {
    const questions = [
      makeQuestion({ id: "q1", type: "rating", topic: "Atendimento" }),
      makeQuestion({ id: "q2", type: "rating", topic: "Produto" }),
    ];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 5, q2: 3 } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "top_topics", question_id: null, visualization: "bar" });

    const result = resolveMetric(widget, data, questions);
    expect(result.kind).toBe("topics");
    if (result.kind === "topics") {
      expect(result.items).toHaveLength(2);
    }
  });

  it("nps retorna valor nulo quando não há pergunta rating_10", () => {
    const widget = makeWidget({ metric: "nps", question_id: null });
    const result = resolveMetric(widget, extractResponseData([], []), []);

    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") expect(result.value).toBeNull();
  });

  it("nps calcula a partir de uma pergunta rating_10", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating_10" })];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 9 } } },
      { id: "r2", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 10 } } },
      { id: "r3", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 0 } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "nps", question_id: null, visualization: "kpi" });

    const result = resolveMetric(widget, data, questions);
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") {
      // 2 promotores, 1 detrator → (2 - 1) / 3 * 100 = 33.33 → 33
      expect(result.value).toBe(33);
    }
  });

  it("nps retorna nulo com múltiplas perguntas rating_10 (ambíguo)", () => {
    const questions = [
      makeQuestion({ id: "q1", type: "rating_10" }),
      makeQuestion({ id: "q2", type: "rating_10" }),
    ];
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: { q1: 9, q2: 9 } } },
    ];
    const data = extractResponseData(responses, questions);
    const widget = makeWidget({ metric: "nps", question_id: null, visualization: "kpi" });

    const result = resolveMetric(widget, data, questions);
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") expect(result.value).toBeNull();
  });

  it("trend retorna pontos de volume", () => {
    const responses: SurveyResponse[] = [
      { id: "r1", survey_id: "s1", created_at: "2026-01-01T00:00:00.000Z", answers: { mode: "dynamic", answers: {} } },
    ];
    const data = extractResponseData(responses, []);
    const widget = makeWidget({ metric: "trend", question_id: null, visualization: "line" });

    const result = resolveMetric(widget, data, []);
    expect(result.kind).toBe("trend");
    if (result.kind === "trend") expect(result.points).toHaveLength(0);
    expect(data.totalResponses).toBe(0);
  });
});

describe("expanded analysis catalog",()=>{
 it("resolves balance, text and contact coverage without exposing contact values",()=>{
  const questions=[makeQuestion({id:"rating",type:"rating"}),makeQuestion({id:"comment",type:"long_text"}),makeQuestion({id:"email",type:"email"})];
  const responses:SurveyResponse[]=[1,2].map(i=>({id:`x${i}`,survey_id:"s1",created_at:`2026-12-1${i}T12:00:00Z`,answers:{mode:"dynamic",answers:{rating:i===1?5:1,comment:i===1?"Comida ótima":"Espera longa",...(i===1?{email:"a@b.com"}:{})}}}));
  const data=extractResponseData(responses,questions);
  expect(resolveMetric(makeWidget({metric:"balance",question_id:"rating"}),data,questions)).toMatchObject({kind:"kpi",value:0,sampleSize:2});
  expect(resolveMetric(makeWidget({metric:"recent_comments",question_id:"comment",visualization:"table"}),data,questions)).toMatchObject({kind:"comments",sampleSize:2});
  expect(resolveMetric(makeWidget({metric:"contact_coverage",question_id:"email"}),data,questions)).toMatchObject({kind:"kpi",value:50});
 });
});

describe("widgets personalizados ricos", () => {
  it("NPS +36 traz promotores/neutros/detratores, média e leitura", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating_10", title: "Recomendaria?" })];
    // 14 respostas: 8 promotores, 3 neutros, 3 detratores → NPS +36.
    const values = [10, 10, 9, 9, 9, 10, 9, 10, 8, 7, 8, 6, 5, 4];
    const responses: SurveyResponse[] = values.map((value, index) => ({
      id: `r${index}`,
      survey_id: "s1",
      created_at: "2026-10-14T12:00:00.000Z",
      answers: { mode: "dynamic", answers: { q1: value } },
    }));
    const result = resolveMetric(
      makeWidget({ metric: "nps", question_id: "q1", title: "Análise" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") {
      expect(result.value).toBe(36);
      expect(result.label).toBe("NPS");
      expect(result.detail).toContain("/10");
      expect(result.segments?.map((segment) => segment.count)).toEqual([8, 3, 3]);
      expect(result.sampleSize).toBe(14);
    }
  });

  it("quantidade de respostas traz evolução de 14 dias e comparação", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating" })];
    const responses: SurveyResponse[] = [
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `old${i}`,
        survey_id: "s1",
        created_at: "2026-10-03T12:00:00.000Z",
        answers: { mode: "dynamic" as const, answers: { q1: 5 } },
      })),
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `new${i}`,
        survey_id: "s1",
        created_at: "2026-10-14T12:00:00.000Z",
        answers: { mode: "dynamic" as const, answers: { q1: 4 } },
      })),
    ];
    const result = resolveMetric(
      makeWidget({ metric: "response_count", question_id: null, title: "Respostas" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") {
      expect(result.value).toBe(14);
      expect(result.unit).toBe("respostas recebidas");
      expect(result.sparkline).toHaveLength(14);
      expect(result.comparison).toContain("+4");
    }
  });

  it("média 1–5 traz escala, mediana e faixas", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating" })];
    const responses: SurveyResponse[] = [5, 4, 3, 1].map((value, index) => ({
      id: `r${index}`,
      survey_id: "s1",
      created_at: "2026-10-14T12:00:00.000Z",
      answers: { mode: "dynamic", answers: { q1: value } },
    }));
    const result = resolveMetric(
      makeWidget({ metric: "average", question_id: "q1" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("kpi");
    if (result.kind === "kpi") {
      expect(result.unit).toBe("/5");
      expect(result.detail).toContain("Mediana");
      expect(result.segments?.map((segment) => segment.count)).toEqual([2, 1, 1]);
    }
  });

  it("evolução usa dia local com zeros e pico diário consistente", () => {
    const questions = [makeQuestion({ id: "q1", type: "rating" })];
    const mk = (id: string, created_at: string): SurveyResponse => ({
      id, survey_id: "s1", created_at,
      answers: { mode: "dynamic", answers: { q1: 5 } },
    });
    const responses = [
      // 19/10 22h em Fortaleza = 20/10 01h UTC: bucket UTC deslocava o pico.
      ...Array.from({ length: 8 }, (_, i) => mk(`a${i}`, "2026-10-20T01:00:00.000Z")),
      ...Array.from({ length: 3 }, (_, i) => mk(`b${i}`, "2026-10-20T15:00:00.000Z")),
      mk("c0", "2026-10-22T15:00:00.000Z"),
    ];
    const result = resolveMetric(
      makeWidget({ metric: "trend", question_id: null, visualization: "line" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("trend");
    if (result.kind === "trend") {
      expect(result.points).toEqual([
        { period: "2026-10-19", value: 8 },
        { period: "2026-10-20", value: 3 },
        { period: "2026-10-21", value: 0 },
        { period: "2026-10-22", value: 1 },
      ]);
      expect(result.insight).toContain("pico diário de 8");
      expect(result.insight).not.toContain("pico de 11");
    }
  });

  it("comentários recentes entregam mais que a primeira página para ver mais", () => {
    const questions = [makeQuestion({ id: "q1", type: "long_text" })];
    const responses: SurveyResponse[] = Array.from({ length: 21 }, (_, i) => ({
      id: `r${i}`, survey_id: "s1",
      created_at: `2026-10-${String(i + 1).padStart(2, "0")}T12:00:00.000Z`,
      answers: { mode: "dynamic", answers: { q1: `comentário ${i}` } },
    }));
    const result = resolveMetric(
      makeWidget({ metric: "recent_comments", question_id: "q1", visualization: "table" }),
      extractResponseData(responses, questions),
      questions,
    );
    expect(result.kind).toBe("comments");
    if (result.kind === "comments") {
      expect(result.sampleSize).toBe(21);
      expect(result.items.length).toBeGreaterThan(8);
    }
  });
});
