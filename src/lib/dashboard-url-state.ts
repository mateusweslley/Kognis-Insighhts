import { addDays, type DashboardPeriodPreset } from "@/lib/dashboard-period";
import type {
  DeepAnalysisFilters,
  DeepAnalysisRatingFilter,
  DeepAnalysisReturnFilter,
} from "@/lib/metrics/deep-analysis";

export type DashboardPeriodUrlState = {
  preset: DashboardPeriodPreset;
  customStart: string;
  customEnd: string;
};

export type DeepAnalysisUrlState = DashboardPeriodUrlState & {
  filters: DeepAnalysisFilters;
};

const presets: DashboardPeriodPreset[] = ["today", "this_week", "7", "30", "90", "custom"];
const ratings: DeepAnalysisRatingFilter[] = ["all", "positive", "neutral", "low", "5", "4", "3", "2", "1"];
const returnAnswers: DeepAnalysisReturnFilter[] = ["all", "yes", "maybe", "no"];

export function parseDashboardPeriodUrlState(query: string, today: string): DashboardPeriodUrlState {
  const params = new URLSearchParams(query);
  const preset = presets.includes(params.get("preset") as DashboardPeriodPreset)
    ? params.get("preset") as DashboardPeriodPreset
    : "30";
  const start = params.get("start");
  const end = params.get("end");
  const hasDateOnlyCustom = isDateOnly(start) && isDateOnly(end);

  // Um personalizado inválido continua personalizado: a interface mostra o
  // aviso e mantém De/Até editáveis, em vez de trocar silenciosamente para
  // 30 dias e fazer a URL discordar do que a pessoa pediu.
  return {
    preset,
    customStart: hasDateOnlyCustom ? start : addDays(today, -29),
    customEnd: hasDateOnlyCustom ? end : today,
  };
}

export function customPeriodError(state: DashboardPeriodUrlState, today: string): string | null {
  if (state.preset !== "custom") return null;
  if (!isDateOnly(state.customStart) || !isDateOnly(state.customEnd)) {
    return "Intervalo personalizado inválido. Ajuste as datas De e Até para continuar.";
  }
  if (state.customStart > state.customEnd) {
    return "Intervalo personalizado inválido: a data inicial está depois da final. Ajuste De ou Até para continuar.";
  }
  if (state.customEnd > today) {
    return "Intervalo personalizado inválido: a data final está no futuro. Ajuste Até para continuar.";
  }
  const days = (Date.parse(`${state.customEnd}T12:00:00Z`) - Date.parse(`${state.customStart}T12:00:00Z`)) / 86_400_000 + 1;
  if (days > 366) {
    return "Intervalo personalizado inválido: o máximo é 366 dias. Ajuste De ou Até para continuar.";
  }
  return null;
}

export function syncDashboardPeriodUrlState(
  current: DashboardPeriodUrlState,
  search: string,
  today: string,
): DashboardPeriodUrlState {
  const next = parseDashboardPeriodUrlState(search, today);
  return buildDashboardPeriodQuery(next) === buildDashboardPeriodQuery(current) ? current : next;
}

export function syncDeepAnalysisUrlState(
  current: DeepAnalysisUrlState,
  search: string,
  today: string,
): DeepAnalysisUrlState {
  const next = parseDeepAnalysisUrlState(search, today);
  return buildDeepAnalysisQuery(next) === buildDeepAnalysisQuery(current) ? current : next;
}

export function buildDashboardPeriodQuery(state: DashboardPeriodUrlState): string {
  const params = new URLSearchParams({ preset: state.preset });
  if (state.preset === "custom") {
    params.set("start", state.customStart);
    params.set("end", state.customEnd);
  }
  return params.toString();
}

export function parseDeepAnalysisUrlState(query: string, today: string): DeepAnalysisUrlState {
  const params = new URLSearchParams(query);
  const rating = params.get("rating");
  const returnAnswer = params.get("return");
  return {
    ...parseDashboardPeriodUrlState(query, today),
    filters: {
      surveyId: clean(params.get("survey")),
      rating: ratings.includes(rating as DeepAnalysisRatingFilter)
        ? rating as DeepAnalysisRatingFilter
        : "all",
      cause: clean(params.get("cause")),
      returnAnswer: returnAnswers.includes(returnAnswer as DeepAnalysisReturnFilter)
        ? returnAnswer as DeepAnalysisReturnFilter
        : "all",
      search: (params.get("q") ?? "").trim().slice(0, 120),
      commentSort: params.get("sort") === "worst" ? "worst" : "recent",
    },
  };
}

export function buildDeepAnalysisQuery(state: DeepAnalysisUrlState): string {
  const params = new URLSearchParams(buildDashboardPeriodQuery(state));
  const { filters } = state;
  if (filters.surveyId) params.set("survey", filters.surveyId);
  if (filters.rating !== "all") params.set("rating", filters.rating);
  if (filters.cause) params.set("cause", filters.cause);
  if (filters.returnAnswer !== "all") params.set("return", filters.returnAnswer);
  if (filters.search) params.set("q", filters.search);
  if (filters.commentSort !== "recent") params.set("sort", filters.commentSort);
  return params.toString();
}

export function normalizeDeepAnalysisFilters(
  filters: DeepAnalysisFilters,
  availableSurveys: Array<{ id: string }>,
  availableCauses: Array<{ label: string }>,
): DeepAnalysisFilters {
  return {
    ...filters,
    surveyId: filters.surveyId && availableSurveys.some((survey) => survey.id === filters.surveyId)
      ? filters.surveyId
      : null,
    cause: filters.cause && availableCauses.some((cause) => cause.label === filters.cause)
      ? filters.cause
      : null,
  };
}

export function countActiveDeepAnalysisFilters(filters: DeepAnalysisFilters): number {
  return [
    filters.surveyId,
    filters.rating !== "all",
    filters.cause,
    filters.returnAnswer !== "all",
    filters.search,
  ].filter(Boolean).length;
}

export function evolutionAxisLabels(points: Array<{ label: string }>): string[] {
  if (!points.length) return [];
  const first = points[0].label;
  const last = points[points.length - 1].label;
  return first === last ? [first] : [first, last];
}

export function deepAnalysisSummaryText(input: {
  state: "loading" | "ready" | "error";
  sampleSize: number | null;
  confidenceLabel: string | null;
  isStale: boolean;
}): string {
  if (input.state === "error" && input.sampleSize === null) {
    return "Recorte indisponível no momento.";
  }
  if (input.sampleSize === null) return "Carregando recorte…";
  const sample = `${input.sampleSize} respostas válidas neste recorte · confiança ${(input.confidenceLabel ?? "").toLowerCase()}`;
  if (input.state === "error") return `Não foi possível atualizar · mostrando recorte anterior com ${sample}`;
  if (input.state === "loading" && input.isStale) return `Atualizando recorte… · mostrando recorte anterior com ${sample}`;
  return sample;
}

function clean(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, 200) : null;
}

function isDateOnly(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
