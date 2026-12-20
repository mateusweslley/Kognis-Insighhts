import { describe, expect, it } from "vitest";

import {
  getAvailableMetricsForQuestion,
  getAvailableMetricsForSurvey,
  getAvailableVisualizationsForMetric,
  isMetricAvailableForQuestion,
  isVisualizationValidForMetric,
} from "@/lib/dashboard-metric-compat";
import type { SurveyQuestion } from "@/types/survey-question";

function question(type: SurveyQuestion["type"]): SurveyQuestion {
  return {
    id: "q1",
    survey_id: "s1",
    type,
    title: "Pergunta",
    description: null,
    required: false,
    position: 1,
    options: [],
    topic: null,
    created_at: "",
    updated_at: "",
  };
}

describe("getAvailableMetricsForQuestion", () => {
  it("rating oferece análises recomendadas e avançadas", () => {
    expect(getAvailableMetricsForQuestion(question("rating"))).toContain("balance");
    expect(getAvailableMetricsForQuestion(question("rating"))).toContain("average_trend");
  });

  it("rating_10 oferece NPS e faixas", () => {
    expect(getAvailableMetricsForQuestion(question("rating_10"))).toEqual(expect.arrayContaining(["nps","promoters_percent","detractors_percent"]));
  });

  it("single_choice oferece distribuição e ranking", () => {
    expect(getAvailableMetricsForQuestion(question("single_choice"))).toEqual(expect.arrayContaining(["distribution","ranking","top_option_share"]));
  });

  it("number oferece estatísticas", () => {
    expect(getAvailableMetricsForQuestion(question("number"))).toEqual(expect.arrayContaining(["average","median","sum","minimum","maximum"]));
  });

  it("short_text oferece leitura qualitativa, não média", () => {
    expect(getAvailableMetricsForQuestion(question("short_text"))).toContain("recent_comments");
    expect(getAvailableMetricsForQuestion(question("short_text"))).not.toContain("average");
  });

  it("contato oferece cobertura sem expor valores", () => {
    for (const type of ["full_name","email","phone"] as const) expect(getAvailableMetricsForQuestion(question(type))).toContain("contact_coverage");
  });
});

describe("isMetricAvailableForQuestion", () => {
  it("rating aceita average", () => {
    expect(isMetricAvailableForQuestion("average", question("rating"))).toBe(true);
  });

  it("short_text rejeita average", () => {
    expect(isMetricAvailableForQuestion("average", question("short_text"))).toBe(false);
  });
});

describe("getAvailableMetricsForSurvey", () => {
  it("oferece volume, evolução e temas", () => {
    expect(getAvailableMetricsForSurvey()).toEqual(["response_count", "trend", "top_topics"]);
  });
});

describe("getAvailableVisualizationsForMetric", () => {
  it("distribution permite pie e bar e table", () => {
    expect(getAvailableVisualizationsForMetric("distribution")).toEqual(["bar", "pie", "table"]);
  });

  it("average permite kpi, bar, line", () => {
    expect(getAvailableVisualizationsForMetric("average")).toEqual(["kpi", "bar", "line"]);
  });

  it("NPS e volume não ficam presos ao KPI solto", () => {
    expect(getAvailableVisualizationsForMetric("nps")).toEqual(["kpi", "bar"]);
    expect(getAvailableVisualizationsForMetric("response_count")).toEqual(["kpi", "bar", "line"]);
  });
});

describe("isVisualizationValidForMetric", () => {
  it("distribution + pie = válido", () => {
    expect(isVisualizationValidForMetric("distribution", "pie")).toBe(true);
  });

  it("average + pie = inválido", () => {
    expect(isVisualizationValidForMetric("average", "pie")).toBe(false);
  });
});
