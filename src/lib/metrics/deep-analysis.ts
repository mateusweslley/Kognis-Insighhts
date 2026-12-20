import { serializeCsvCell } from "@/lib/csv-cell";
import { normalizeDeepAnalysisFilters } from "@/lib/dashboard-url-state";
import {
  calculateDashboardEvolution,
  classifyConfidence,
  classifyHealth,
  extractDashboardInsightRecords,
  normalizeDashboardText,
  type DashboardConfidence,
  type DashboardEvolutionPoint,
  type DashboardHealthLabel,
  type DashboardInsightRecord,
} from "@/lib/metrics/dashboard-insights";
import type { SurveyResponse } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

export type DeepAnalysisRatingFilter = "all" | "positive" | "neutral" | "low" | "5" | "4" | "3" | "2" | "1";
export type DeepAnalysisReturnFilter = "all" | "yes" | "maybe" | "no";
export type DeepAnalysisCommentSort = "recent" | "worst";

export type DeepAnalysisFilters = {
  surveyId: string | null;
  rating: DeepAnalysisRatingFilter;
  cause: string | null;
  returnAnswer: DeepAnalysisReturnFilter;
  search: string;
  commentSort: DeepAnalysisCommentSort;
};

export type DeepAnalysisSummary = {
  sampleSize: number;
  averageRating: number | null;
  balance: number | null;
  positivePercent: number | null;
  negativePercent: number | null;
  returnYesPercent: number | null;
  returnTotal: number;
  mainCause: string | null;
  confidence: DashboardConfidence;
  health: DashboardHealthLabel;
};

export type DeepAnalysisCauseRow = {
  label: string;
  count: number;
  sharePercent: number;
  averageRating: number;
  lowRatingCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  returnYes: number;
  returnMaybe: number;
  returnNo: number;
  returnTotal: number;
  returnYesPercent: number | null;
};

export type DeepAnalysisComment = {
  responseId: string;
  surveyId: string;
  surveyTitle: string;
  createdAt: string;
  rating: number;
  cause: string | null;
  returnAnswer: "yes" | "maybe" | "no" | null;
  comment: string;
};

export type DeepAnalysisResult = {
  status: "value" | "no_data" | "error";
  filters: DeepAnalysisFilters;
  availableSurveys: Array<{ id: string; title: string; responses: number }>;
  availableCauses: Array<{ label: string; count: number }>;
  current: DeepAnalysisSummary;
  previous: DeepAnalysisSummary;
  comparison: {
    conclusive: boolean;
    message: string;
    sampleDelta: number;
    averageDelta: number | null;
    balanceDelta: number | null;
    returnYesDelta: number | null;
  };
  distribution: Array<{ rating: number; count: number; percent: number }>;
  evolution: DashboardEvolutionPoint[];
  causes: DeepAnalysisCauseRow[];
  returnByRatingBand: Array<{
    band: "positive" | "neutral" | "low";
    label: string;
    count: number;
    averageRating: number | null;
    yes: number;
    maybe: number;
    no: number;
    returnTotal: number;
    yesPercent: number | null;
  }>;
  comments: DeepAnalysisComment[];
  totalComments: number;
  insight: { title: string; evidence: string; action: string };
  csvRows: Array<{
    createdAt: string;
    surveyTitle: string;
    rating: number;
    cause: string | null;
    returnAnswer: "yes" | "maybe" | "no" | null;
    comment: string | null;
  }>;
};

export function parseDeepAnalysisFilters(params: URLSearchParams): DeepAnalysisFilters {
  const rating = params.get("rating");
  const returnAnswer = params.get("return");
  return {
    surveyId: clean(params.get("survey")),
    rating: isRatingFilter(rating) ? rating : "all",
    cause: clean(params.get("cause")),
    returnAnswer: returnAnswer === "yes" || returnAnswer === "maybe" || returnAnswer === "no" ? returnAnswer : "all",
    search: (params.get("q") ?? "").trim().slice(0, 120),
    commentSort: params.get("sort") === "worst" ? "worst" : "recent",
  };
}

export function calculateDeepAnalysis(input: {
  startMs: number;
  endMs: number;
  previousStartMs: number;
  previousEndMs: number;
  datasets: Array<{ surveyId: string; surveyTitle: string; questions: SurveyQuestion[]; responses: SurveyResponse[] }>;
  primaryQuestionIdBySurvey: ReadonlyMap<string, string | null>;
  filters: DeepAnalysisFilters;
  error?: boolean;
}): DeepAnalysisResult {
  const surveyTitles = new Map(input.datasets.map((dataset) => [dataset.surveyId, dataset.surveyTitle]));
  const currentAll = extractDashboardInsightRecords({ ...input, startMs: input.startMs, endMs: input.endMs });
  const previousAll = extractDashboardInsightRecords({
    ...input,
    startMs: input.previousStartMs,
    endMs: input.previousEndMs,
  });
  const availableSurveys = input.datasets.map((dataset) => ({
    id: dataset.surveyId,
    title: dataset.surveyTitle,
    responses: currentAll.filter((record) => record.response.survey_id === dataset.surveyId).length,
  })).sort((a, b) => b.responses - a.responses || a.title.localeCompare(b.title, "pt-BR"));
  const availableCauses = countCauses(currentAll);
  // A URL pode trazer pesquisa/causa que não existe neste recorte. O servidor
  // devolve os filtros efetivos para a UI não contar um filtro invisível
  // (select em "Todas") nem zerar a análise por um valor inválido.
  const filters = input.error
    ? input.filters
    : normalizeDeepAnalysisFilters(input.filters, availableSurveys, availableCauses);
  const currentRecords = filterRecords(currentAll, filters);
  const previousRecords = filterRecords(previousAll, filters);
  const current = summarize(currentRecords);
  const previous = summarize(previousRecords);
  const conclusive = current.confidence.level !== "insufficient" && previous.confidence.level !== "insufficient";
  const causes = causeRows(currentRecords);
  const commentsAll = currentRecords
    .filter((record) => record.comment)
    .map((record) => toComment(record, surveyTitles));
  const comments = [...commentsAll]
    .sort((a, b) => filters.commentSort === "worst"
      ? a.rating - b.rating || Date.parse(b.createdAt) - Date.parse(a.createdAt)
      : Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 50);

  return {
    status: input.error ? "error" : currentRecords.length ? "value" : "no_data",
    filters,
    availableSurveys,
    availableCauses,
    current,
    previous,
    comparison: {
      conclusive,
      message: conclusive
        ? "Comparação com o período anterior equivalente, usando o mesmo recorte."
        : "Ainda não dá para concluir a comparação: um dos períodos tem menos de 10 respostas válidas neste recorte.",
      sampleDelta: current.sampleSize - previous.sampleSize,
      averageDelta: delta(current.averageRating, previous.averageRating),
      balanceDelta: delta(current.balance, previous.balance),
      returnYesDelta: delta(current.returnYesPercent, previous.returnYesPercent),
    },
    distribution: [5, 4, 3, 2, 1].map((rating) => {
      const count = currentRecords.filter((record) => record.rating === rating).length;
      return { rating, count, percent: currentRecords.length ? (count / currentRecords.length) * 100 : 0 };
    }),
    evolution: calculateDashboardEvolution(currentRecords, input.startMs, input.endMs),
    causes,
    returnByRatingBand: returnBands(currentRecords),
    comments,
    totalComments: commentsAll.length,
    insight: buildInsight(current, previous, causes, conclusive),
    csvRows: currentRecords.map((record) => ({
      createdAt: record.response.created_at,
      surveyTitle: surveyTitles.get(record.response.survey_id) ?? record.response.survey_id,
      rating: record.rating,
      cause: record.cause,
      returnAnswer: record.returnAnswer,
      comment: record.comment,
    })),
  };
}

export function deepAnalysisToCsv(result: DeepAnalysisResult): string {
  const header = ["data", "pesquisa", "nota", "causa", "voltaria", "comentario"];
  const returnLabels = { yes: "Sim", maybe: "Talvez", no: "Não" } as const;
  const lines = result.csvRows.map((row) => [
    row.createdAt,
    row.surveyTitle,
    row.rating,
    row.cause ?? "",
    row.returnAnswer ? returnLabels[row.returnAnswer] : "",
    row.comment ?? "",
  ].map(serializeCsvCell).join(";"));
  return `\uFEFF${header.map(serializeCsvCell).join(";")}\r\n${lines.join("\r\n")}${lines.length ? "\r\n" : ""}`;
}

function filterRecords(records: DashboardInsightRecord[], filters: DeepAnalysisFilters) {
  const search = normalizeDashboardText(filters.search.trim());
  return records.filter((record) => {
    if (filters.surveyId && record.response.survey_id !== filters.surveyId) return false;
    if (!matchesRating(record.rating, filters.rating)) return false;
    if (filters.cause && record.cause !== filters.cause) return false;
    if (filters.returnAnswer !== "all" && record.returnAnswer !== filters.returnAnswer) return false;
    if (search && !normalizeDashboardText(record.comment ?? "").includes(search)) return false;
    return true;
  });
}

function matchesRating(rating: number, filter: DeepAnalysisRatingFilter) {
  if (filter === "all") return true;
  if (filter === "positive") return rating >= 4;
  if (filter === "neutral") return rating === 3;
  if (filter === "low") return rating <= 2;
  return rating === Number(filter);
}

function summarize(records: DashboardInsightRecord[]): DeepAnalysisSummary {
  const sampleSize = records.length;
  const positive = records.filter((record) => record.rating >= 4).length;
  const negative = records.filter((record) => record.rating <= 2).length;
  const positivePercent = sampleSize ? (positive / sampleSize) * 100 : null;
  const negativePercent = sampleSize ? (negative / sampleSize) * 100 : null;
  const balance = positivePercent === null || negativePercent === null ? null : positivePercent - negativePercent;
  const confidence = classifyConfidence(sampleSize);
  const returns = records.filter((record) => record.returnAnswer);
  const yes = returns.filter((record) => record.returnAnswer === "yes").length;
  return {
    sampleSize,
    averageRating: sampleSize ? records.reduce((sum, record) => sum + record.rating, 0) / sampleSize : null,
    balance,
    positivePercent,
    negativePercent,
    returnYesPercent: returns.length ? (yes / returns.length) * 100 : null,
    returnTotal: returns.length,
    mainCause: countCauses(records)[0]?.label ?? null,
    confidence,
    health: classifyHealth(balance, confidence),
  };
}

function countCauses(records: DashboardInsightRecord[]) {
  const counts = new Map<string, number>();
  for (const record of records) if (record.cause) counts.set(record.cause, (counts.get(record.cause) ?? 0) + 1);
  return [...counts.entries()].map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

function causeRows(records: DashboardInsightRecord[]): DeepAnalysisCauseRow[] {
  const withCause = records.filter((record) => record.cause);
  const grouped = new Map<string, DashboardInsightRecord[]>();
  for (const record of withCause) grouped.set(record.cause!, [...(grouped.get(record.cause!) ?? []), record]);
  return [...grouped.entries()].map(([label, items]) => {
    const yes = items.filter((item) => item.returnAnswer === "yes").length;
    const maybe = items.filter((item) => item.returnAnswer === "maybe").length;
    const no = items.filter((item) => item.returnAnswer === "no").length;
    const returnTotal = yes + maybe + no;
    return {
      label,
      count: items.length,
      sharePercent: withCause.length ? (items.length / withCause.length) * 100 : 0,
      averageRating: items.reduce((sum, item) => sum + item.rating, 0) / items.length,
      lowRatingCount: items.filter((item) => item.rating <= 2).length,
      distribution: {
        1: items.filter((item) => item.rating === 1).length,
        2: items.filter((item) => item.rating === 2).length,
        3: items.filter((item) => item.rating === 3).length,
        4: items.filter((item) => item.rating === 4).length,
        5: items.filter((item) => item.rating === 5).length,
      },
      returnYes: yes,
      returnMaybe: maybe,
      returnNo: no,
      returnTotal,
      returnYesPercent: returnTotal ? (yes / returnTotal) * 100 : null,
    };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

function returnBands(records: DashboardInsightRecord[]): DeepAnalysisResult["returnByRatingBand"] {
  const bands = [
    { band: "positive" as const, label: "Notas 4–5", items: records.filter((r) => r.rating >= 4) },
    { band: "neutral" as const, label: "Nota 3", items: records.filter((r) => r.rating === 3) },
    { band: "low" as const, label: "Notas 1–2", items: records.filter((r) => r.rating <= 2) },
  ];
  return bands.map(({ band, label, items }) => {
    const yes = items.filter((item) => item.returnAnswer === "yes").length;
    const maybe = items.filter((item) => item.returnAnswer === "maybe").length;
    const no = items.filter((item) => item.returnAnswer === "no").length;
    const returnTotal = yes + maybe + no;
    return {
      band,
      label,
      count: items.length,
      averageRating: items.length ? items.reduce((sum, item) => sum + item.rating, 0) / items.length : null,
      yes,
      maybe,
      no,
      returnTotal,
      yesPercent: returnTotal ? (yes / returnTotal) * 100 : null,
    };
  });
}

function buildInsight(
  current: DeepAnalysisSummary,
  previous: DeepAnalysisSummary,
  causes: DeepAnalysisCauseRow[],
  conclusive: boolean,
) {
  if (current.confidence.level === "insufficient") {
    return {
      title: "Este recorte ainda está pequeno para concluir.",
      evidence: `n=${current.sampleSize} no período atual; são necessárias pelo menos 10 respostas válidas para uma primeira leitura.`,
      action: "Amplie o período ou remova um filtro antes de decidir.",
    };
  }
  const risk = [...causes].filter((cause) => cause.lowRatingCount > 0)
    .sort((a, b) => b.lowRatingCount - a.lowRatingCount || b.count - a.count)[0];
  const lowCount = causes.reduce((sum, cause) => sum + cause.lowRatingCount, 0);
  if (risk && lowCount >= 3 && risk.lowRatingCount / lowCount >= 0.4) {
    return {
      title: `${risk.label} concentra as notas baixas deste recorte.`,
      evidence: `${risk.lowRatingCount} de ${lowCount} notas baixas com causa · média ${format(risk.averageRating)}/5 · n=${current.sampleSize}.`,
      action: `Revise ${risk.label.toLowerCase()} e compare o próximo período com o mesmo filtro.`,
    };
  }
  if (conclusive && current.balance !== null && previous.balance !== null) {
    const deltaBalance = current.balance - previous.balance;
    return {
      title: deltaBalance >= 0 ? "O saldo melhorou neste recorte." : "O saldo piorou neste recorte.",
      evidence: `Saldo ${formatSigned(current.balance)} agora contra ${formatSigned(previous.balance)} antes · n=${current.sampleSize} e n=${previous.sampleSize}.`,
      action: deltaBalance >= 0
        ? "Mantenha o que mudou e confirme se a melhora se sustenta."
        : "Abra os comentários piores e a causa dominante para achar o ponto de virada.",
    };
  }
  const main = causes[0];
  return {
    title: main ? `${main.label} é a causa dominante deste recorte.` : `Saúde ${current.health.toLowerCase()} neste recorte.`,
    evidence: main
      ? `${format(main.sharePercent)}% das respostas com causa · média ${format(main.averageRating)}/5 · n=${current.sampleSize}.`
      : `Média ${format(current.averageRating)}/5 · saldo ${formatSigned(current.balance)} · n=${current.sampleSize}.`,
    action: "Use causa × retorno e os comentários para decidir onde agir primeiro.",
  };
}

function toComment(record: DashboardInsightRecord, titles: Map<string, string>): DeepAnalysisComment {
  return {
    responseId: record.response.id,
    surveyId: record.response.survey_id,
    surveyTitle: titles.get(record.response.survey_id) ?? record.response.survey_id,
    createdAt: record.response.created_at,
    rating: record.rating,
    cause: record.cause,
    returnAnswer: record.returnAnswer,
    comment: record.comment!,
  };
}

function delta(current: number | null, previous: number | null) {
  return current === null || previous === null ? null : current - previous;
}
function clean(value: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, 160) : null;
}
function isRatingFilter(value: string | null): value is DeepAnalysisRatingFilter {
  return ["all", "positive", "neutral", "low", "5", "4", "3", "2", "1"].includes(value ?? "");
}
function format(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value);
}
function formatSigned(value: number | null) {
  if (value === null) return "—";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}
