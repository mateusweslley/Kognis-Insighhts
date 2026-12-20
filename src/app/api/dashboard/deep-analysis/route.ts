import { NextResponse } from "next/server";

import { previousDashboardPeriod, resolveDashboardPeriod } from "@/lib/dashboard-period";
import { loadCurrentDashboardKpiSourceData } from "@/lib/dashboard-kpi-source.server";
import {
  calculateDeepAnalysis,
  deepAnalysisToCsv,
  parseDeepAnalysisFilters,
} from "@/lib/metrics/deep-analysis";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  let period;
  try {
    period = resolveDashboardPeriod({
      preset: url.searchParams.get("preset"),
      start: url.searchParams.get("start"),
      end: url.searchParams.get("end"),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Período inválido." },
      { status: 400 },
    );
  }

  const source = await loadCurrentDashboardKpiSourceData(new Date(), period);
  const surveys = source.surveys.status === "success" ? source.surveys.data : [];
  const questions = source.questions.status === "success" ? source.questions.data : [];
  const responses = source.responses.status === "success" ? source.responses.data : [];
  const previous = previousDashboardPeriod(period);
  const analysis = calculateDeepAnalysis({
    startMs: Date.parse(period.start),
    endMs: Date.parse(period.end),
    previousStartMs: Date.parse(previous.start),
    previousEndMs: Date.parse(previous.end),
    datasets: surveys.map((survey) => ({
      surveyId: survey.id,
      surveyTitle: survey.title,
      questions: questions.filter((question) => question.survey_id === survey.id),
      responses: responses.filter((response) => response.survey_id === survey.id),
    })),
    primaryQuestionIdBySurvey: source.primaryQuestionConfiguration.status === "success"
      ? source.primaryQuestionConfiguration.data
      : new Map(),
    filters: parseDeepAnalysisFilters(url.searchParams),
    error: source.company.status === "error"
      || source.surveys.status === "error"
      || source.questions.status === "error"
      || source.responses.status === "error"
      || source.primaryQuestionConfiguration.status === "error",
  });

  if (url.searchParams.get("format") === "csv") {
    return new Response(deepAnalysisToCsv(analysis), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="kognis-analise-profunda.csv"',
        "Content-Type": "text/csv; charset=utf-8",
      },
    });
  }

  return NextResponse.json(
    {
      period,
      previousPeriod: previous,
      analysis,
      primaryQuestionConfigurationUnavailable: source.primaryQuestionConfiguration.status === "error",
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
