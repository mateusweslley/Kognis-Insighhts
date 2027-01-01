// Motor determinístico de insights da Visão geral.
// Entrada já limitada à empresa autenticada; sem Supabase nem UI.
import { isDynamicResponseAnswers } from "@/lib/response-utils";
import { parseStrictNumericValue } from "@/lib/metrics/metrics-engine";
import { addDays, localDateKey, zonedMidnight } from "@/lib/dashboard-period";
import type { SurveyResponse } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

export type DashboardConfidence = {
  level: "insufficient" | "low" | "moderate" | "high";
  label: "Insuficiente" | "Baixa" | "Moderada" | "Alta";
  sampleSize: number;
};

export type DashboardHealthLabel =
  | "Excelente"
  | "Boa"
  | "Regular"
  | "Atenção necessária"
  | "Aguardando dados";

export type DashboardCauseInsight = {
  label: string;
  count: number;
  sharePercent: number;
  averageRating: number | null;
  lowRatingCount: number;
};

export type DashboardReturnIntention = {
  yes: number;
  maybe: number;
  no: number;
  total: number;
  yesPercent: number | null;
  maybePercent: number | null;
  noPercent: number | null;
};

export type DashboardAlert = {
  responseId: string;
  surveyId: string;
  createdAt: string;
  rating: number;
  cause: string | null;
  comment: string | null;
};

export type DashboardEvolutionPoint = {
  start: string;
  label: string;
  responses: number;
  averageRating: number | null;
  balance: number | null;
};

export type DashboardCouponSummary =
  | { status: "error" }
  | {
      status: "value";
      issuedInPeriod: number;
      redeemedInPeriod: number;
      redemptionPercent: number | null;
      activeCampaigns: number;
      activeCapTotal: number | null;
      activeIssuedTotal: number;
    };

export type DashboardInsights = {
  status: "value" | "no_data" | "error";
  sampleSize: number;
  averageRating: number | null;
  positivePercent: number | null;
  negativePercent: number | null;
  balance: number | null;
  confidence: DashboardConfidence;
  health: DashboardHealthLabel;
  distribution: Array<{ rating: number; count: number; percent: number }>;
  causes: DashboardCauseInsight[];
  mainCause: DashboardCauseInsight | null;
  riskCause: DashboardCauseInsight | null;
  returnIntention: DashboardReturnIntention;
  alerts: DashboardAlert[];
  recentComments: DashboardAlert[];
  evolution: DashboardEvolutionPoint[];
  insight: { title: string; evidence: string; action: string };
  coupons: DashboardCouponSummary;
};

export type DashboardCouponCampaignInput = {
  id: string;
  status: string;
  maxClaimsTotal: number | null;
};

export type DashboardCouponClaimInput = {
  campaignId: string;
  status: string;
  issuedAt: string;
  redeemedAt: string | null;
};

export type DashboardInsightRecord = {
  response: SurveyResponse;
  rating: number;
  cause: string | null;
  returnAnswer: "yes" | "maybe" | "no" | null;
  comment: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function classifyConfidence(sampleSize: number): DashboardConfidence {
  if (sampleSize < 10) return { level: "insufficient", label: "Insuficiente", sampleSize };
  if (sampleSize < 30) return { level: "low", label: "Baixa", sampleSize };
  if (sampleSize < 100) return { level: "moderate", label: "Moderada", sampleSize };
  return { level: "high", label: "Alta", sampleSize };
}

export function classifyHealth(balance: number | null, confidence: DashboardConfidence): DashboardHealthLabel {
  if (balance === null || confidence.level === "insufficient") return "Aguardando dados";
  if (balance >= 60) return "Excelente";
  if (balance >= 40) return "Boa";
  if (balance >= 10) return "Regular";
  return "Atenção necessária";
}

export function calculateDashboardInsights(input: {
  startMs: number;
  endMs: number;
  datasets: Array<{ surveyId: string; questions: SurveyQuestion[]; responses: SurveyResponse[] }>;
  primaryQuestionIdBySurvey: ReadonlyMap<string, string | null>;
  hasCompatiblePrimary: boolean;
  error?: boolean;
  couponCampaigns?: DashboardCouponCampaignInput[];
  couponClaims?: DashboardCouponClaimInput[];
  couponsError?: boolean;
}): DashboardInsights {
  const coupons = calculateCoupons(input);
  if (input.error) return emptyInsights("error", coupons, input.startMs, input.endMs);

  const records = extractDashboardInsightRecords(input);
  const sampleSize = records.length;
  const confidence = classifyConfidence(sampleSize);
  const distribution = [5, 4, 3, 2, 1].map((rating) => {
    const count = records.filter((record) => record.rating === rating).length;
    return { rating, count, percent: sampleSize ? (count / sampleSize) * 100 : 0 };
  });
  const positiveCount = records.filter((r) => r.rating >= 4).length;
  const negativeCount = records.filter((r) => r.rating <= 2).length;
  const positivePercent = sampleSize ? (positiveCount / sampleSize) * 100 : null;
  const negativePercent = sampleSize ? (negativeCount / sampleSize) * 100 : null;
  const balance = positivePercent === null || negativePercent === null ? null : positivePercent - negativePercent;
  const averageRating = sampleSize ? records.reduce((sum, r) => sum + r.rating, 0) / sampleSize : null;
  const causes = calculateCauses(records);
  const mainCause = causes[0] ?? null;
  const riskCause = [...causes]
    .filter((cause) => cause.lowRatingCount > 0)
    .sort((a, b) => b.lowRatingCount - a.lowRatingCount || b.count - a.count)[0] ?? null;
  const returnIntention = calculateReturnIntention(records);
  const alerts = records.filter((r) => r.rating <= 2).slice(0, 5).map(toAlert);
  const recentComments = records.filter((r) => r.comment).slice(0, 3).map(toAlert);
  const health = classifyHealth(balance, confidence);

  return {
    status: input.hasCompatiblePrimary && sampleSize > 0 ? "value" : "no_data",
    sampleSize,
    averageRating,
    positivePercent,
    negativePercent,
    balance,
    confidence,
    health,
    distribution,
    causes,
    mainCause,
    riskCause,
    returnIntention,
    alerts,
    recentComments,
    evolution: calculateDashboardEvolution(records, input.startMs, input.endMs),
    insight: buildInsight({ sampleSize, confidence, health, mainCause, riskCause, negativeCount, returnIntention }),
    coupons,
  };
}

export function extractDashboardInsightRecords(input: {
  startMs: number;
  endMs: number;
  datasets: Array<{ surveyId: string; questions: SurveyQuestion[]; responses: SurveyResponse[] }>;
  primaryQuestionIdBySurvey: ReadonlyMap<string, string | null>;
}): DashboardInsightRecord[] {
  const records: DashboardInsightRecord[] = [];
  const seen = new Set<string>();
  for (const dataset of input.datasets) {
    const primaryId = input.primaryQuestionIdBySurvey.get(dataset.surveyId);
    const primary = dataset.questions.find((q) => q.id === primaryId);
    if (!primary || primary.survey_id !== dataset.surveyId || primary.type !== "rating") continue;
    const causeQuestion = findQuestion(dataset.questions, isCauseQuestion);
    const returnQuestion = findQuestion(dataset.questions, isReturnQuestion);
    const commentQuestion = findQuestion(dataset.questions, isCommentQuestion);
    for (const response of dataset.responses) {
      if (seen.has(response.id)) continue;
      const timestamp = Date.parse(response.created_at);
      if (!Number.isFinite(timestamp) || timestamp < input.startMs || timestamp >= input.endMs) continue;
      const rating = readRating(response, primary.id);
      if (rating === null) continue;
      seen.add(response.id);
      records.push({
        response,
        rating,
        cause: causeQuestion ? readChoice(response, causeQuestion) : null,
        returnAnswer: returnQuestion ? normalizeReturnAnswer(readChoice(response, returnQuestion)) : null,
        comment: commentQuestion ? readText(response, commentQuestion.id) : readLegacyComment(response),
      });
    }
  }
  return records.sort((a, b) => Date.parse(b.response.created_at) - Date.parse(a.response.created_at));
}

function emptyInsights(
  status: "error" | "no_data",
  coupons: DashboardCouponSummary,
  startMs: number,
  endMs: number,
): DashboardInsights {
  const confidence = classifyConfidence(0);
  return {
    status,
    sampleSize: 0,
    averageRating: null,
    positivePercent: null,
    negativePercent: null,
    balance: null,
    confidence,
    health: "Aguardando dados",
    distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: 0, percent: 0 })),
    causes: [],
    mainCause: null,
    riskCause: null,
    returnIntention: calculateReturnIntention([]),
    alerts: [],
    recentComments: [],
    evolution: calculateDashboardEvolution([], startMs, endMs),
    insight: {
      title: status === "error" ? "Não foi possível ler os sinais agora." : "Ainda não há dados suficientes para concluir.",
      evidence: "Sem amostra válida no período.",
      action: "Exponha o QR e peça a avaliação ao fim da experiência.",
    },
    coupons,
  };
}

function calculateCauses(records: DashboardInsightRecord[]): DashboardCauseInsight[] {
  const withCause = records.filter((record) => record.cause);
  const grouped = new Map<string, DashboardInsightRecord[]>();
  for (const record of withCause) {
    const current = grouped.get(record.cause!) ?? [];
    current.push(record);
    grouped.set(record.cause!, current);
  }
  return [...grouped.entries()]
    .map(([label, items]) => ({
      label,
      count: items.length,
      sharePercent: withCause.length ? (items.length / withCause.length) * 100 : 0,
      averageRating: items.reduce((sum, item) => sum + item.rating, 0) / items.length,
      lowRatingCount: items.filter((item) => item.rating <= 2).length,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

function calculateReturnIntention(records: DashboardInsightRecord[]): DashboardReturnIntention {
  const yes = records.filter((r) => r.returnAnswer === "yes").length;
  const maybe = records.filter((r) => r.returnAnswer === "maybe").length;
  const no = records.filter((r) => r.returnAnswer === "no").length;
  const total = yes + maybe + no;
  const pct = (value: number) => (total ? (value / total) * 100 : null);
  return { yes, maybe, no, total, yesPercent: pct(yes), maybePercent: pct(maybe), noPercent: pct(no) };
}

export function calculateDashboardEvolution(records: DashboardInsightRecord[], startMs: number, endMs: number): DashboardEvolutionPoint[] {
  const firstDate = localDateKey(new Date(startMs));
  const lastDate = localDateKey(new Date(endMs - 1));
  const totalDays = Math.max(1, Math.round((Date.parse(`${lastDate}T12:00:00Z`) - Date.parse(`${firstDate}T12:00:00Z`)) / DAY_MS) + 1);
  const bucketDays = totalDays > 31 ? 7 : 1;
  const points: DashboardEvolutionPoint[] = [];
  for (let offset = 0; offset < totalDays; offset += bucketDays) {
    const date = addDays(firstDate, offset);
    const bucketStart = Math.max(startMs, zonedMidnight(date).getTime());
    const bucketEnd = Math.min(endMs, zonedMidnight(addDays(date, bucketDays)).getTime());
    const items = records.filter((record) => {
      const timestamp = Date.parse(record.response.created_at);
      return timestamp >= bucketStart && timestamp < bucketEnd;
    });
    const positive = items.filter((item) => item.rating >= 4).length;
    const negative = items.filter((item) => item.rating <= 2).length;
    points.push({
      start: new Date(bucketStart).toISOString(),
      label: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Fortaleza" }).format(new Date(bucketStart)),
      responses: items.length,
      averageRating: items.length ? items.reduce((sum, item) => sum + item.rating, 0) / items.length : null,
      balance: items.length ? ((positive - negative) / items.length) * 100 : null,
    });
  }
  return points;
}

function buildInsight(input: {
  sampleSize: number;
  confidence: DashboardConfidence;
  health: DashboardHealthLabel;
  mainCause: DashboardCauseInsight | null;
  riskCause: DashboardCauseInsight | null;
  negativeCount: number;
  returnIntention: DashboardReturnIntention;
}): DashboardInsights["insight"] {
  if (input.confidence.level === "insufficient") {
    return {
      title: "Ainda estamos ouvindo a casa.",
      evidence: `${input.sampleSize} ${input.sampleSize === 1 ? "resposta válida" : "respostas válidas"} no período; são necessárias pelo menos 10 para uma primeira leitura.`,
      action: "Mantenha o QR visível e peça a avaliação ao fim da experiência.",
    };
  }
  if (input.riskCause && input.negativeCount >= 3 && input.riskCause.lowRatingCount / input.negativeCount >= 0.4) {
    return {
      title: `${input.riskCause.label} concentra o risco agora.`,
      evidence: `${input.riskCause.lowRatingCount} de ${input.negativeCount} notas baixas apontaram ${input.riskCause.label.toLowerCase()} · n=${input.sampleSize}.`,
      action: `Revise ${input.riskCause.label.toLowerCase()} no próximo turno e acompanhe as notas baixas.`,
    };
  }
  if (input.mainCause) {
    return {
      title: `${input.mainCause.label} é o que mais pesa na experiência.`,
      evidence: `${formatPercent(input.mainCause.sharePercent)} das respostas com causa · nota média ${formatNumber(input.mainCause.averageRating)}/5 · n=${input.sampleSize}.`,
      action: input.health === "Excelente" || input.health === "Boa"
        ? "Proteja esse ponto forte e siga ouvindo para confirmar a tendência."
        : "Priorize esse ponto e observe se o saldo melhora no próximo período.",
    };
  }
  return {
    title: `A experiência está em estado “${input.health}”.`,
    evidence: `Leitura baseada em ${input.sampleSize} respostas válidas no período.`,
    action: "Adicione uma pergunta de causa para descobrir o que mais pesa na nota.",
  };
}

function calculateCoupons(input: {
  startMs: number;
  endMs: number;
  couponCampaigns?: DashboardCouponCampaignInput[];
  couponClaims?: DashboardCouponClaimInput[];
  couponsError?: boolean;
}): DashboardCouponSummary {
  if (input.couponsError) return { status: "error" };
  const campaigns = input.couponCampaigns ?? [];
  const campaignIds = new Set(campaigns.map((campaign) => campaign.id));
  const claims = (input.couponClaims ?? []).filter(
    (claim) =>
      campaignIds.has(claim.campaignId) &&
      (claim.status === "issued" || claim.status === "redeemed"),
  );
  const issuedInPeriod = claims.filter((claim) => inPeriod(claim.issuedAt, input.startMs, input.endMs)).length;
  const redeemedInPeriod = claims.filter(
    (claim) => claim.redeemedAt && inPeriod(claim.redeemedAt, input.startMs, input.endMs),
  ).length;
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "active");
  const activeIds = new Set(activeCampaigns.map((campaign) => campaign.id));
  const caps = activeCampaigns.map((campaign) => campaign.maxClaimsTotal);
  return {
    status: "value",
    issuedInPeriod,
    redeemedInPeriod,
    redemptionPercent: issuedInPeriod ? (redeemedInPeriod / issuedInPeriod) * 100 : null,
    activeCampaigns: activeCampaigns.length,
    activeCapTotal: caps.length && caps.every((cap) => typeof cap === "number")
      ? caps.reduce((sum, cap) => sum + (cap ?? 0), 0)
      : null,
    activeIssuedTotal: claims.filter((claim) => activeIds.has(claim.campaignId)).length,
  };
}

function inPeriod(value: string, startMs: number, endMs: number): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp >= startMs && timestamp < endMs;
}

function findQuestion(
  questions: SurveyQuestion[],
  predicate: (question: SurveyQuestion) => boolean,
): SurveyQuestion | undefined {
  return [...questions].sort((a, b) => a.position - b.position).find(predicate);
}

function normalizedTitle(question: SurveyQuestion): string {
  return normalizeDashboardText(`${question.title} ${question.topic ?? ""}`);
}

function isCauseQuestion(question: SurveyQuestion): boolean {
  return question.type === "single_choice" && /(pesou|motivo|causa|principal|influenciou)/.test(normalizedTitle(question));
}

function isReturnQuestion(question: SurveyQuestion): boolean {
  return question.type === "single_choice" && /(voltaria|retornaria|voltar aqui)/.test(normalizedTitle(question));
}

function isCommentQuestion(question: SurveyQuestion): boolean {
  return (question.type === "long_text" || question.type === "short_text")
    && /(coment|observa|conte|experiencia)/.test(normalizedTitle(question));
}

function readRating(response: SurveyResponse, questionId: string): number | null {
  if (!isDynamicResponseAnswers(response.answers)) return null;
  const value = parseStrictNumericValue(response.answers.answers[questionId]);
  return value !== null && Number.isInteger(value) && value >= 1 && value <= 5 ? value : null;
}

function readChoice(response: SurveyResponse, question: SurveyQuestion): string | null {
  if (!isDynamicResponseAnswers(response.answers)) return null;
  const value = response.answers.answers[question.id];
  return typeof value === "string" && question.options.includes(value) ? value : null;
}

function readText(response: SurveyResponse, questionId: string): string | null {
  if (!isDynamicResponseAnswers(response.answers)) return null;
  const value = response.answers.answers[questionId];
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 280) : null;
}

function readLegacyComment(response: SurveyResponse): string | null {
  if (isDynamicResponseAnswers(response.answers)) return null;
  const value = response.answers.comment;
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 280) : null;
}

function normalizeReturnAnswer(value: string | null): DashboardInsightRecord["returnAnswer"] {
  if (!value) return null;
  const normalized = normalizeDashboardText(value);
  if (/^(sim|com certeza|voltaria)/.test(normalized)) return "yes";
  if (/(talvez|depende|possivelmente)/.test(normalized)) return "maybe";
  if (/^(nao|nunca|dificilmente)/.test(normalized)) return "no";
  return null;
}

export function normalizeDashboardText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function toAlert(record: DashboardInsightRecord): DashboardAlert {
  return {
    responseId: record.response.id,
    surveyId: record.response.survey_id,
    createdAt: record.response.created_at,
    rating: record.rating,
    cause: record.cause,
    comment: record.comment,
  };
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value)}%`;
}

function formatNumber(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value);
}
