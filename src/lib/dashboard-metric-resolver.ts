// Resolve uma métrica de widget para um resultado pronto para renderização.
// Camada pura: recebe dados já extraídos e usa somente o Metrics Engine.

import {
  classifyNps,
  computeChoiceDistribution,
  computeNps,
  computeNumericStats,
  computeRatingStats,
  computeTopicMetrics,
  type TopicEntry,
} from "@/lib/metrics/metrics-engine";
import type { ExtractedResponseData } from "@/lib/metrics/extract";
import type { DashboardMetric, DashboardWidget } from "@/types/dashboard";
import type { SurveyQuestion } from "@/types/survey-question";
import { classifyConfidence } from "@/lib/metrics/dashboard-insights";
import { addDays, localDateKey } from "@/lib/dashboard-period";
import { dashboardMetricLabels } from "@/lib/dashboard-metric-compat";

export type MetricSegment = {
  label: string;
  count: number;
  percent: number;
  tone: "success" | "warning" | "danger" | "brand" | "neutral";
};

export type MetricResult =
  | {
      kind: "kpi";
      value: number | null;
      /** Rótulo semântico da análise (nunca o título repetido do widget). */
      label: string;
      sampleSize?: number;
      confidenceLabel?: string;
      format?: "number" | "percent" | "balance";
      /** Unidade/escala exibida junto ao número, ex.: "/5", "respostas". */
      unit?: string;
      /** Contexto curto: numerador/denominador, média, período… */
      detail?: string;
      /** Leitura curta e determinística do número. */
      interpretation?: string;
      segments?: MetricSegment[];
      sparkline?: Array<{ period: string; value: number }>;
      comparison?: string;
      periodLabel?: string;
      questionTitle?: string;
    }
  | { kind: "comments"; items: Array<{ text: string; createdAt: string }>; sampleSize: number; confidenceLabel: string; insight?: string }
  | {
      kind: "distribution";
      labels: string[];
      values: number[];
      percentages?: number[];
      total?: number;
      emptyMessage?: string;
      sampleSize?: number;
      confidenceLabel?: string;
      insight?: string;
    }
  | {
      kind: "trend";
      points: Array<{ period: string; value: number }>;
      sampleSize?: number;
      confidenceLabel?: string;
      insight?: string;
      unit?: string;
    }
  | {
      kind: "topics";
      items: Array<{ topic: string | null; count: number; avgRating: number | null }>;
      sampleSize?: number;
      confidenceLabel?: string;
      insight?: string;
    };

// Resolve a métrica de um widget a partir dos dados extraídos e das perguntas.
export function resolveMetric(
  widget: DashboardWidget,
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  const chart = widget.visualization === "bar" || widget.visualization === "line";
  switch (widget.metric) {
    case "response_count":
      return chart
        ? volumeTrend(data.timestamps, "respostas")
        : countKpi(widget, data.timestamps, "respostas recebidas", questions);

    case "average":
      if (widget.visualization === "bar") return resolveDistribution(widget, data, questions);
      if (widget.visualization === "line") return resolveAverageTrend(widget, data);
      return resolveAverage(widget, data, questions);

    case "distribution":
      return resolveDistribution(widget, data, questions);

    case "trend":
      return volumeTrend(data.timestamps, "respostas");

    case "top_topics":
      return resolveTopics(data, questions);

    case "nps":
      return resolveNps(widget, data, questions);
    case "answered_count":
    case "text_volume": {
      const entries = questionEntries(widget, data);
      return chart
        ? volumeTrend(entries.map((e) => e.createdAt), widget.metric === "text_volume" ? "comentários" : "respostas")
        : countKpi(widget, entries.map((e) => e.createdAt), widget.metric === "text_volume" ? "comentários recebidos" : "respostas nesta pergunta", questions);
    }
    case "completion_rate":
    case "contact_coverage": {
      const n = values(widget, data).length;
      return kpi(widget, data.totalResponses ? (n / data.totalResponses) * 100 : null, data.totalResponses, "percent", {
        detail: `${n} de ${data.totalResponses} respostas`,
        interpretation:
          widget.metric === "contact_coverage"
            ? "Cobertura do dado, sem expor valores de contato."
            : "Parcela das respostas que preencheram esta pergunta.",
        segments: shareSegments(n, data.totalResponses, widget.metric === "contact_coverage" ? "Deixaram o dado" : "Responderam"),
        questionTitle: questionTitle(widget, questions),
      });
    }
    case "median": case "sum": case "minimum": case "maximum": return resolveNumericSummary(widget,data,questions);
    case "positive_percent": case "negative_percent": case "balance": return resolvePerception(widget,data,questions);
    case "promoters_percent": case "passives_percent": case "detractors_percent": return resolveNpsShare(widget,data,questions);
    case "ranking": { const d=resolveDistribution(widget,data,questions); if(d.kind!=="distribution") return d; const rows=d.labels.map((label,i)=>({label,value:d.values[i]??0,pct:d.percentages?.[i]})).sort((a,b)=>b.value-a.value); return {...d,labels:rows.map(r=>r.label),values:rows.map(r=>r.value),percentages:rows.map(r=>r.pct??0),insight:rows[0]&&d.total?`“${rows[0].label}” lidera com ${rows[0].value} de ${d.total} respostas.`:d.insight}; }
    case "top_option_share": {
      const d = resolveDistribution(widget, data, questions);
      if (chart) return d;
      const total = d.kind === "distribution" ? d.values.reduce((a, b) => a + b, 0) : 0;
      const topIndex = d.kind === "distribution" ? d.values.indexOf(Math.max(0, ...d.values)) : -1;
      const top = topIndex >= 0 && d.kind === "distribution" ? d.values[topIndex] : 0;
      const leader = topIndex >= 0 && d.kind === "distribution" ? d.labels[topIndex] : null;
      return kpi(widget, total ? (top / total) * 100 : null, total, "percent", {
        detail: leader ? `“${leader}” · ${top} de ${total} respostas` : undefined,
        interpretation: leader ? "Peso da opção mais escolhida nesta pergunta." : undefined,
        segments: shareSegments(top, total, "Opção líder"),
        questionTitle: questionTitle(widget, questions),
      });
    }
    case "average_trend": return resolveAverageTrend(widget,data);
    case "recent_comments": { const entries=(widget.question_id ? data.entriesByQuestion?.get(widget.question_id) ?? [] : []).filter(e=>typeof e.value==="string"&&e.value.trim()); return {kind:"comments",items:[...entries].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,50).map(e=>({text:String(e.value),createdAt:e.createdAt})),sampleSize:entries.length,confidenceLabel:classifyConfidence(entries.length).label,insight:entries.length?`${entries.length} ${entries.length===1?"comentário":"comentários"} para leitura qualitativa, do mais recente ao mais antigo.`:"Ainda não há comentários nesta pergunta."}; }
    case "top_terms": return resolveTopTerms(widget,data);

    default:
      return { kind: "kpi", value: null, label: dashboardMetricLabels[widget.metric] ?? "Análise" };
  }
}

function resolveAverage(
  widget: DashboardWidget,
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  if (widget.question_id) {
    const question = questions.find((q) => q.id === widget.question_id);
    const values = data.valuesByQuestion.get(widget.question_id) ?? [];

    if (question?.type === "rating") {
      const stats = computeRatingStats(values);
      const numeric = values.map(Number).filter((n) => n >= 1 && n <= 5);
      return kpi(widget, stats.average, stats.count, "number", {
        unit: "/5",
        detail: stats.count ? `Mediana ${formatNumber(median(numeric))}/5 · ${stats.count} avaliações válidas` : undefined,
        interpretation: averageInterpretation(stats.average, 5),
        segments: ratingSegments(numeric),
        questionTitle: question.title,
      });
    }

    if (question?.type === "number" || question?.type === "rating_10") {
      const stats = computeNumericStats(values);
      const numeric = numericValues(widget, data, questions);
      const isScale = question.type === "rating_10";
      return kpi(widget, stats.average, stats.count, "number", {
        unit: isScale ? "/10" : undefined,
        detail: stats.count
          ? `Mediana ${formatNumber(median(numeric))}${isScale ? "/10" : ""} · entre ${formatNumber(Math.min(...numeric))} e ${formatNumber(Math.max(...numeric))}`
          : undefined,
        interpretation: isScale ? averageInterpretation(stats.average, 10) : "Média dos valores válidos desta pergunta.",
        segments: isScale ? npsSegments(computeNps(values)) : undefined,
        questionTitle: question.title,
      });
    }
  }

  // Sem pergunta específica: média dos ratings legados.
  const stats = computeRatingStats(data.legacyRatings);
  return kpi(widget, stats.average, stats.count, "number", {
    unit: "/5",
    detail: stats.count ? `${stats.count} avaliações válidas` : undefined,
    interpretation: averageInterpretation(stats.average, 5),
    segments: ratingSegments(data.legacyRatings),
  });
}

function resolveDistribution(
  widget: DashboardWidget,
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  const question = widget.question_id
    ? questions.find((q) => q.id === widget.question_id)
    : undefined;

  if (question?.type === "single_choice") {
    const values = data.valuesByQuestion.get(question.id) ?? [];
    const dist = computeChoiceDistribution(values, question.options);
    return {
      kind: "distribution",
      labels: dist.buckets.map((b) => b.value),
      values: dist.buckets.map((b) => b.count),
      percentages: dist.buckets.map((b) => b.pct),
      total: dist.total,
      emptyMessage: "Ainda não há respostas para esta pergunta",
      sampleSize: dist.total,
      confidenceLabel: classifyConfidence(dist.total).label,
      insight: distributionInsight(dist.buckets.map((b) => b.value), dist.buckets.map((b) => b.count), dist.total),
    };
  }

  if (question?.type === "rating" || question?.type === "rating_10") {
    const values = data.valuesByQuestion.get(question.id) ?? [];

    // Distribuição de rating usa a faixa própria do tipo.
    const min = question.type === "rating" ? 1 : 0;
    const max = question.type === "rating" ? 5 : 10;
    const labels: string[] = [];
    const counts: number[] = [];

    for (let value = min; value <= max; value += 1) {
      labels.push(String(value));
      counts.push(0);
    }

    for (const raw of values) {
      const number = typeof raw === "number" ? raw : Number(raw);
      if (Number.isInteger(number) && number >= min && number <= max) {
        counts[number - min] += 1;
      }
    }

    const total = counts.reduce((sum, count) => sum + count, 0);
    return {
      kind: "distribution",
      labels,
      values: counts,
      percentages: counts.map((count) => (total ? count / total : 0)),
      total,
      emptyMessage: "Ainda não há respostas para esta pergunta",
      sampleSize: total,
      confidenceLabel: classifyConfidence(total).label,
      insight: distributionInsight(labels.map((label) => `${label}${question.type === "rating" ? "★" : ""}`), counts, total),
    };
  }

  if (question?.type === "number") {
    const counts = new Map<number, number>();
    for (const raw of data.valuesByQuestion.get(question.id) ?? []) { const n=Number(raw); if(Number.isFinite(n)) counts.set(n,(counts.get(n)??0)+1); }
    const rows=[...counts].sort((a,b)=>a[0]-b[0]); const total=rows.reduce((sum,r)=>sum+r[1],0);
    return {kind:"distribution",labels:rows.map(r=>String(r[0])),values:rows.map(r=>r[1]),percentages:rows.map(r=>total?r[1]/total:0),total,emptyMessage:"Ainda não há respostas para esta pergunta",sampleSize:total,confidenceLabel:classifyConfidence(total).label,insight:distributionInsight(rows.map(r=>String(r[0])),rows.map(r=>r[1]),total)};
  }
  // Sem pergunta elegível: retorna vazio.
  return { kind: "distribution", labels: [], values: [] };
}

function resolveTopics(
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  const entries: TopicEntry[] = [];

  for (const question of questions) {
    const values = data.valuesByQuestion.get(question.id) ?? [];
    const topic = question.topic ?? null;

    for (const value of values) {
      entries.push({ topic, value });
    }
  }

  const metrics = computeTopicMetrics(entries);

  const total = metrics.reduce((sum, metric) => sum + metric.count, 0);
  const leader = [...metrics].sort((a, b) => b.count - a.count)[0];
  return {
    kind: "topics",
    items: metrics.map((metric) => ({
      topic: metric.topic,
      count: metric.count,
      avgRating: metric.avgRating,
    })),
    sampleSize: total,
    confidenceLabel: classifyConfidence(total).label,
    insight: leader && total ? `“${leader.topic ?? "Sem tópico"}” concentra ${leader.count} de ${total} respostas.` : undefined,
  };
}

// Resolve NPS com identificação determinística da pergunta 0–10:
// - usa o `question_id` do widget se ele for do tipo `rating_10`;
// - senão, exige exatamente uma pergunta `rating_10` na pesquisa.
// Múltiplas perguntas compatíveis ou ausência delas → NPS indisponível (null).
function resolveNps(
  widget: DashboardWidget,
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  let questionId: string | null = null;

  if (widget.question_id) {
    const target = questions.find((q) => q.id === widget.question_id);
    if (target?.type === "rating_10") {
      questionId = target.id;
    }
  } else {
    const rating10 = questions.filter((q) => q.type === "rating_10");
    if (rating10.length === 1) {
      questionId = rating10[0].id;
    }
  }

  if (!questionId) {
    return {
      kind: "kpi",
      value: null,
      label: "NPS",
      detail: "Selecione uma pergunta de nota 0–10 para calcular o NPS.",
      interpretation: "Sem pergunta compatível, a Kognis não inventa o indicador.",
    };
  }

  const values = data.valuesByQuestion.get(questionId) ?? [];
  const stats = computeNps(values);
  const numeric = values.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 10);
  const average = numeric.length ? numeric.reduce((a, b) => a + b, 0) / numeric.length : null;
  const classification = classifyNps(stats.score);
  const question = questions.find((q) => q.id === questionId);

  if (widget.visualization === "bar") {
    const segments = npsSegments(stats);
    return {
      kind: "distribution",
      labels: segments.map((segment) => segment.label),
      values: segments.map((segment) => segment.count),
      percentages: segments.map((segment) => segment.percent / 100),
      total: stats.count,
      emptyMessage: "Ainda não há respostas para esta pergunta",
      sampleSize: stats.count,
      confidenceLabel: classifyConfidence(stats.count).label,
      insight: stats.score === null ? undefined : `NPS ${stats.score > 0 ? "+" : ""}${stats.score}${classification ? ` · ${classification.label}` : ""} · média ${formatNumber(average)}/10.`,
    };
  }

  return kpi(widget, stats.score, stats.count, "balance", {
    detail: stats.count
      ? `Média ${formatNumber(average)}/10${classification ? ` · leitura ${classification.label.toLowerCase()}` : ""}`
      : undefined,
    interpretation: classification ? npsInterpretation(classification.band) : undefined,
    segments: npsSegments(stats),
    questionTitle: question?.title,
  });
}

function values(widget: DashboardWidget, data: ExtractedResponseData) { return widget.question_id ? data.valuesByQuestion.get(widget.question_id) ?? [] : []; }
function questionEntries(widget: DashboardWidget, data: ExtractedResponseData) {
  return widget.question_id ? data.entriesByQuestion?.get(widget.question_id) ?? [] : [];
}
function questionTitle(widget: DashboardWidget, questions: SurveyQuestion[]): string | undefined {
  return questions.find((q) => q.id === widget.question_id)?.title;
}

type KpiContext = Partial<Extract<MetricResult, { kind: "kpi" }>>;

function kpi(
  widget: DashboardWidget,
  value: number | null,
  sampleSize: number,
  format: "number" | "percent" | "balance" = "number",
  context: KpiContext = {},
): MetricResult {
  return {
    kind: "kpi",
    value,
    label: dashboardMetricLabels[widget.metric] ?? "Análise",
    sampleSize,
    confidenceLabel: classifyConfidence(sampleSize).label,
    format,
    periodLabel: "Todo o período",
    ...context,
  };
}

function countKpi(
  widget: DashboardWidget,
  timestamps: string[],
  unit: string,
  questions: SurveyQuestion[],
): MetricResult {
  const valid = timestamps.filter((t) => Number.isFinite(Date.parse(t))).sort();
  const comparison = recentComparison(valid);
  return kpi(widget, valid.length, valid.length, "number", {
    unit,
    detail: valid.length
      ? `De ${formatDate(valid[0])} a ${formatDate(valid[valid.length - 1])}`
      : "Nenhuma resposta recebida ainda.",
    interpretation: valid.length
      ? "Volume total recebido; a mini-evolução mostra os últimos 14 dias até a resposta mais recente."
      : "Exponha o QR/link para começar a receber respostas.",
    sparkline: sparkline(valid, 14),
    comparison,
    questionTitle: questionTitle(widget, questions),
  });
}

function volumeTrend(timestamps: string[], unit: string): MetricResult {
  // Mesma série diária local (America/Fortaleza) da mini-evolução do KPI de
  // respostas, com zeros nos dias sem resposta: sem isso o bucket UTC
  // deslocava o pico de dia e a linha suave parecia acumulado.
  const counts = new Map<string, number>();
  for (const timestamp of timestamps) {
    if (!Number.isFinite(Date.parse(timestamp))) continue;
    const key = localDateKey(timestamp);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const days = [...counts.keys()].sort();
  const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
  if (!days.length) {
    return {
      kind: "trend", points: [], sampleSize: 0,
      confidenceLabel: classifyConfidence(0).label, unit,
      insight: `Ainda não há ${unit} para mostrar evolução.`,
    };
  }
  const first = days[0];
  const last = days[days.length - 1];
  const spanDays = Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000) + 1;
  const bucketDays = spanDays > 92 ? 7 : 1;
  const points: Array<{ period: string; value: number }> = [];
  for (let offset = 0; offset < spanDays; offset += bucketDays) {
    const period = addDays(first, offset);
    let value = 0;
    for (let day = 0; day < bucketDays && offset + day < spanDays; day += 1) {
      value += counts.get(addDays(first, offset + day)) ?? 0;
    }
    points.push({ period, value });
  }
  const peak = [...points].sort((a, b) => b.value - a.value || a.period.localeCompare(b.period))[0];
  return {
    kind: "trend",
    points,
    sampleSize: total,
    confidenceLabel: classifyConfidence(total).label,
    unit,
    insight: bucketDays === 7
      ? `${total} ${unit} no total · pico semanal de ${peak.value} na semana de ${formatDate(peak.period)}.`
      : `${total} ${unit} no total · pico diário de ${peak.value} em ${formatDate(peak.period)}.`,
  };
}

function sparkline(timestamps: string[], days: number) {
  if (!timestamps.length) return [];
  const anchor = localDateKey(timestamps[timestamps.length - 1]);
  const counts = new Map<string, number>();
  for (const timestamp of timestamps) {
    const key = localDateKey(timestamp);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from({ length: days }, (_, index) => {
    const period = addDays(anchor, index - (days - 1));
    return { period, value: counts.get(period) ?? 0 };
  });
}

function recentComparison(timestamps: string[]): string | undefined {
  if (!timestamps.length) return undefined;
  const anchor = localDateKey(timestamps[timestamps.length - 1]);
  const keys = timestamps.map((t) => localDateKey(t));
  const inRange = (startOffset: number, endOffset: number) =>
    keys.filter((key) => key >= addDays(anchor, startOffset) && key <= addDays(anchor, endOffset)).length;
  const current = inRange(-6, 0);
  const previous = inRange(-13, -7);
  if (previous === 0) {
    return current > 0
      ? `${current} nos 7 dias até a última resposta · sem base nos 7 dias anteriores`
      : undefined;
  }
  const delta = current - previous;
  const percent = Math.round((delta / previous) * 100);
  return `${current} nos últimos 7 dias da série · ${delta > 0 ? "+" : ""}${delta} (${percent > 0 ? "+" : ""}${percent}%) vs. 7 dias anteriores`;
}

function shareSegments(part: number, total: number, label: string): MetricSegment[] {
  if (!total) return [];
  const percent = (part / total) * 100;
  return [
    { label, count: part, percent, tone: percent >= 70 ? "success" : percent >= 40 ? "warning" : "danger" },
    { label: "Restante", count: total - part, percent: 100 - percent, tone: "neutral" },
  ];
}

function ratingSegments(values: number[]): MetricSegment[] {
  if (!values.length) return [];
  const positive = values.filter((n) => n >= 4).length;
  const neutral = values.filter((n) => n === 3).length;
  const negative = values.filter((n) => n <= 2).length;
  const pct = (count: number) => (count / values.length) * 100;
  return [
    { label: "Positivas 4–5", count: positive, percent: pct(positive), tone: "success" },
    { label: "Neutras 3", count: neutral, percent: pct(neutral), tone: "warning" },
    { label: "Negativas 1–2", count: negative, percent: pct(negative), tone: "danger" },
  ];
}

function npsSegments(stats: ReturnType<typeof computeNps>): MetricSegment[] {
  if (!stats.count) return [];
  const pct = (count: number) => (count / stats.count) * 100;
  return [
    { label: "Promotores 9–10", count: stats.promoters, percent: pct(stats.promoters), tone: "success" },
    { label: "Neutros 7–8", count: stats.passives, percent: pct(stats.passives), tone: "warning" },
    { label: "Detratores 0–6", count: stats.detractors, percent: pct(stats.detractors), tone: "danger" },
  ];
}

function distributionInsight(labels: string[], counts: number[], total: number): string | undefined {
  if (!total || !labels.length) return undefined;
  const topIndex = counts.indexOf(Math.max(...counts));
  const percent = Math.round((counts[topIndex] / total) * 100);
  return `“${labels[topIndex]}” concentra ${counts[topIndex]} de ${total} respostas (${percent}%).`;
}

function averageInterpretation(average: number | null, scale: 5 | 10): string | undefined {
  if (average === null) return undefined;
  const ratio = average / scale;
  if (ratio >= 0.8) return "Média alta: a experiência está encantando na maioria das respostas.";
  if (ratio >= 0.65) return "Média boa, com espaço claro para subir.";
  if (ratio >= 0.5) return "Média regular: vale investigar o que mais pesou nas notas baixas.";
  return "Média baixa: priorize as causas das avaliações negativas.";
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function formatNumber(value: number | null): string {
  return value === null
    ? "—"
    : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
}

function formatDate(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Fortaleza",
  }).format(date);
}

function numericValues(widget: DashboardWidget, data: ExtractedResponseData, questions: SurveyQuestion[]) { const q=questions.find(x=>x.id===widget.question_id); const raw=values(widget,data); return raw.map(Number).filter(n=>Number.isFinite(n)&&(q?.type!=="rating"||(n>=1&&n<=5))&&(q?.type!=="rating_10"||(n>=0&&n<=10))); }
function resolveNumericSummary(widget: DashboardWidget,data:ExtractedResponseData,questions:SurveyQuestion[]):MetricResult{const v=numericValues(widget,data,questions).sort((a,b)=>a-b); if(!v.length)return kpi(widget,null,0,"number",{questionTitle:questionTitle(widget,questions)}); const mid=Math.floor(v.length/2); const value=widget.metric==="median"?(v.length%2?v[mid]:(v[mid-1]+v[mid])/2):widget.metric==="sum"?v.reduce((a,b)=>a+b,0):widget.metric==="minimum"?v[0]:v[v.length-1]; const question=questions.find(q=>q.id===widget.question_id); const scale=question?.type==="rating"?"/5":question?.type==="rating_10"?"/10":undefined; return kpi(widget,value,v.length,"number",{unit:scale,detail:`Entre ${formatNumber(v[0])} e ${formatNumber(v[v.length-1])} · média ${formatNumber(v.reduce((a,b)=>a+b,0)/v.length)}${scale??""}`,interpretation:widget.metric==="median"?"Valor central: metade das respostas fica abaixo e metade acima.":widget.metric==="sum"?"Total acumulado dos valores válidos.":"Extremo válido recebido nesta pergunta.",questionTitle:question?.title});}
function resolvePerception(widget:DashboardWidget,data:ExtractedResponseData,questions:SurveyQuestion[]):MetricResult{const v=values(widget,data).map(Number).filter(n=>n>=1&&n<=5); if(!v.length)return kpi(widget,null,0,widget.metric==="balance"?"balance":"percent",{questionTitle:questionTitle(widget,questions)}); const posCount=v.filter(n=>n>=4).length,negCount=v.filter(n=>n<=2).length; const pos=posCount/v.length*100,neg=negCount/v.length*100; const value=widget.metric==="positive_percent"?pos:widget.metric==="negative_percent"?neg:pos-neg; if(widget.visualization==="bar"){const segments=ratingSegments(v); return {kind:"distribution",labels:segments.map(s=>s.label),values:segments.map(s=>s.count),percentages:segments.map(s=>s.percent/100),total:v.length,sampleSize:v.length,confidenceLabel:classifyConfidence(v.length).label,insight:`Saldo ${Math.round(pos-neg)>0?"+":""}${Math.round(pos-neg)} · ${posCount} positivas e ${negCount} negativas em ${v.length} avaliações.`};} return kpi(widget,value,v.length,widget.metric==="balance"?"balance":"percent",{detail:`${posCount} positivas · ${v.filter(n=>n===3).length} neutras · ${negCount} negativas`,interpretation:widget.metric==="balance"?"Positivas (4–5) menos negativas (1–2); neutras aparecem na distribuição, fora do saldo.":widget.metric==="positive_percent"?"Parcela de avaliações 4–5 nesta pergunta.":"Parcela de avaliações 1–2 que pede atenção.",segments:ratingSegments(v),questionTitle:questionTitle(widget,questions)});}
function resolveNpsShare(widget:DashboardWidget,data:ExtractedResponseData,questions:SurveyQuestion[]):MetricResult{const v=numericValues(widget,data,questions); if(!v.length)return kpi(widget,null,0,"percent",{questionTitle:questionTitle(widget,questions)}); const stats=computeNps(v); const count=widget.metric==="promoters_percent"?stats.promoters:widget.metric==="passives_percent"?stats.passives:stats.detractors; const range=widget.metric==="promoters_percent"?"notas 9–10":widget.metric==="passives_percent"?"notas 7–8":"notas 0–6"; if(widget.visualization==="bar"){const segments=npsSegments(stats); return {kind:"distribution",labels:segments.map(s=>s.label),values:segments.map(s=>s.count),percentages:segments.map(s=>s.percent/100),total:stats.count,sampleSize:stats.count,confidenceLabel:classifyConfidence(stats.count).label,insight:`NPS ${stats.score!==null&&stats.score>0?"+":""}${stats.score??"—"} · ${count} de ${stats.count} respostas em ${range}.`};} return kpi(widget,count/v.length*100,v.length,"percent",{detail:`${count} de ${v.length} respostas em ${range} · NPS ${stats.score!==null&&stats.score>0?"+":""}${stats.score??"—"}`,interpretation:widget.metric==="promoters_percent"?"Clientes mais propensos a recomendar a casa.":widget.metric==="passives_percent"?"Satisfeitos, mas ainda sem entusiasmo para recomendar.":"Clientes insatisfeitos que podem afastar outros.",segments:npsSegments(stats),questionTitle:questionTitle(widget,questions)});}
function resolveAverageTrend(widget:DashboardWidget,data:ExtractedResponseData):MetricResult{const entries=widget.question_id?data.entriesByQuestion?.get(widget.question_id)??[]:[]; const groups=new Map<string,number[]>(); for(const e of entries){const n=Number(e.value); if(!Number.isFinite(n))continue; const key=localDateKey(e.createdAt); groups.set(key,[...(groups.get(key)??[]),n]);} const points=[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([period,v])=>({period,value:v.reduce((a,b)=>a+b,0)/v.length})); const sample=[...groups.values()].reduce((sum,v)=>sum+v.length,0); const first=points[0],last=points[points.length-1]; return {kind:"trend",points,sampleSize:sample,confidenceLabel:classifyConfidence(sample).label,unit:"média",insight:first&&last?points.length>1?`Média de ${formatNumber(first.value)} em ${formatDate(first.period)} para ${formatNumber(last.value)} em ${formatDate(last.period)}.`:`Média ${formatNumber(last.value)} em ${formatDate(last.period)}.`:"Ainda não há respostas para mostrar a evolução da média."};}
function resolveTopTerms(widget:DashboardWidget,data:ExtractedResponseData):MetricResult{const stop=new Set(["para","como","muito","mais","estava","está","com","uma","que","não","foi","por","dos","das","era","sou","minha","meu"]); const counts=new Map<string,number>(); let sample=0; for(const raw of values(widget,data)){if(typeof raw!=="string"||!raw.trim())continue;sample++; for(const term of raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z0-9]+/).filter(t=>t.length>3&&!stop.has(t))) counts.set(term,(counts.get(term)??0)+1);} const rows=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,10); return {kind:"distribution",labels:rows.map(r=>r[0]),values:rows.map(r=>r[1]),percentages:rows.map(r=>sample?r[1]/sample:0),total:sample,emptyMessage:"Ainda não há comentários para analisar.",sampleSize:sample,confidenceLabel:classifyConfidence(sample).label,insight:rows[0]?`“${rows[0][0]}” é o termo mais citado, em ${rows[0][1]} comentários.`:"Ainda não há comentários para analisar."};}

function npsInterpretation(band: string): string {
  switch (band) {
    case "critical": return "Detratores superam promotores: priorize as causas das notas baixas.";
    case "attention": return "Faixa baixa: reduza detratores para sair da zona de atenção.";
    case "good": return "Faixa positiva: promotores superam detratores, mas ainda há espaço para reduzir detratores.";
    case "very_good": return "Faixa muito boa: a maioria recomenda a casa; siga reduzindo detratores.";
    default: return "Faixa excelente: clientes encantados e propensos a recomendar a casa.";
  }
}
