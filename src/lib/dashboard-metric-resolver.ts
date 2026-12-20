// Resolve uma métrica de widget para um resultado pronto para renderização.
// Camada pura: recebe dados já extraídos e usa somente o Metrics Engine.

import {
  computeChoiceDistribution,
  computeNps,
  computeNumericStats,
  computeRatingStats,
  computeResponseVolumeOverTime,
  computeTopicMetrics,
  type TopicEntry,
} from "@/lib/metrics/metrics-engine";
import type { ExtractedResponseData } from "@/lib/metrics/extract";
import type { DashboardMetric, DashboardWidget } from "@/types/dashboard";
import type { SurveyQuestion } from "@/types/survey-question";
import { classifyConfidence } from "@/lib/metrics/dashboard-insights";
import { localDateKey } from "@/lib/dashboard-period";

export type MetricResult =
  | { kind: "kpi"; value: number | null; label: string; sampleSize?: number; confidenceLabel?: string; format?: "number" | "percent" | "balance"; detail?: string }
  | { kind: "comments"; items: Array<{ text: string; createdAt: string }>; sampleSize: number; confidenceLabel: string }
  | {
      kind: "distribution";
      labels: string[];
      values: number[];
      percentages?: number[];
      total?: number;
      emptyMessage?: string;
    }
  | { kind: "trend"; points: Array<{ period: string; value: number }> }
  | { kind: "topics"; items: Array<{ topic: string | null; count: number; avgRating: number | null }> };

// Resolve a métrica de um widget a partir dos dados extraídos e das perguntas.
export function resolveMetric(
  widget: DashboardWidget,
  data: ExtractedResponseData,
  questions: SurveyQuestion[],
): MetricResult {
  switch (widget.metric) {
    case "response_count":
      return kpi(widget, data.totalResponses, data.totalResponses);

    case "average":
      return resolveAverage(widget, data, questions);

    case "distribution":
      return resolveDistribution(widget, data, questions);

    case "trend":
      return {
        kind: "trend",
        points: computeResponseVolumeOverTime(data.timestamps, "day"),
      };

    case "top_topics":
      return resolveTopics(data, questions);

    case "nps":
      return resolveNps(widget, data, questions);
    case "answered_count": case "text_volume": return kpi(widget, values(widget,data).length, values(widget,data).length);
    case "completion_rate": case "contact_coverage": { const n=values(widget,data).length; return kpi(widget, data.totalResponses ? n/data.totalResponses*100 : null, n, "percent"); }
    case "median": case "sum": case "minimum": case "maximum": return resolveNumericSummary(widget,data,questions);
    case "positive_percent": case "negative_percent": case "balance": return resolvePerception(widget,data);
    case "promoters_percent": case "passives_percent": case "detractors_percent": return resolveNpsShare(widget,data,questions);
    case "ranking": { const d=resolveDistribution(widget,data,questions); if(d.kind!=="distribution") return d; const rows=d.labels.map((label,i)=>({label,value:d.values[i]??0,pct:d.percentages?.[i]})).sort((a,b)=>b.value-a.value); return {...d,labels:rows.map(r=>r.label),values:rows.map(r=>r.value),percentages:rows.map(r=>r.pct??0)}; }
    case "top_option_share": { const d=resolveDistribution(widget,data,questions); const total=d.kind==="distribution" ? d.values.reduce((a,b)=>a+b,0):0; const top=d.kind==="distribution" ? Math.max(0,...d.values):0; return kpi(widget,total?top/total*100:null,total,"percent"); }
    case "average_trend": return resolveAverageTrend(widget,data);
    case "recent_comments": { const entries=(widget.question_id ? data.entriesByQuestion?.get(widget.question_id) ?? [] : []).filter(e=>typeof e.value==="string"&&e.value.trim()); return {kind:"comments",items:[...entries].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,8).map(e=>({text:String(e.value),createdAt:e.createdAt})),sampleSize:entries.length,confidenceLabel:classifyConfidence(entries.length).label}; }
    case "top_terms": return resolveTopTerms(widget,data);

    default:
      return { kind: "kpi", value: null, label: widget.title };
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
      return kpi(widget, stats.average, stats.count);
    }

    if (question?.type === "number" || question?.type === "rating_10") {
      const stats = computeNumericStats(values);
      return kpi(widget, stats.average, stats.count);
    }
  }

  // Sem pergunta específica: média dos ratings legados.
  const stats = computeRatingStats(data.legacyRatings);
  return kpi(widget, stats.average, stats.count);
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
    };
  }

  if (question?.type === "number") {
    const counts = new Map<number, number>();
    for (const raw of data.valuesByQuestion.get(question.id) ?? []) { const n=Number(raw); if(Number.isFinite(n)) counts.set(n,(counts.get(n)??0)+1); }
    const rows=[...counts].sort((a,b)=>a[0]-b[0]); const total=rows.reduce((sum,r)=>sum+r[1],0);
    return {kind:"distribution",labels:rows.map(r=>String(r[0])),values:rows.map(r=>r[1]),percentages:rows.map(r=>total?r[1]/total:0),total,emptyMessage:"Ainda não há respostas para esta pergunta"};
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

  return {
    kind: "topics",
    items: metrics.map((metric) => ({
      topic: metric.topic,
      count: metric.count,
      avgRating: metric.avgRating,
    })),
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
    return { kind: "kpi", value: null, label: widget.title };
  }

  const values = data.valuesByQuestion.get(questionId) ?? [];
  const stats = computeNps(values);

  return kpi(widget, stats.score, stats.count, "balance");
}

function values(widget: DashboardWidget, data: ExtractedResponseData) { return widget.question_id ? data.valuesByQuestion.get(widget.question_id) ?? [] : []; }
function kpi(widget: DashboardWidget, value: number | null, sampleSize: number, format: "number"|"percent"|"balance" = "number"): MetricResult { return {kind:"kpi",value,label:widget.title,sampleSize,confidenceLabel:classifyConfidence(sampleSize).label,format}; }
function numericValues(widget: DashboardWidget, data: ExtractedResponseData, questions: SurveyQuestion[]) { const q=questions.find(x=>x.id===widget.question_id); const raw=values(widget,data); return raw.map(Number).filter(n=>Number.isFinite(n)&&(q?.type!=="rating"||(n>=1&&n<=5))&&(q?.type!=="rating_10"||(n>=0&&n<=10))); }
function resolveNumericSummary(widget: DashboardWidget,data:ExtractedResponseData,questions:SurveyQuestion[]):MetricResult{const v=numericValues(widget,data,questions).sort((a,b)=>a-b); if(!v.length)return kpi(widget,null,0); const mid=Math.floor(v.length/2); const value=widget.metric==="median"?(v.length%2?v[mid]:(v[mid-1]+v[mid])/2):widget.metric==="sum"?v.reduce((a,b)=>a+b,0):widget.metric==="minimum"?v[0]:v[v.length-1]; return kpi(widget,value,v.length);}
function resolvePerception(widget:DashboardWidget,data:ExtractedResponseData):MetricResult{const v=values(widget,data).map(Number).filter(n=>n>=1&&n<=5); if(!v.length)return kpi(widget,null,0,"percent"); const pos=v.filter(n=>n>=4).length/v.length*100,neg=v.filter(n=>n<=2).length/v.length*100; return kpi(widget,widget.metric==="positive_percent"?pos:widget.metric==="negative_percent"?neg:pos-neg,v.length,widget.metric==="balance"?"balance":"percent");}
function resolveNpsShare(widget:DashboardWidget,data:ExtractedResponseData,questions:SurveyQuestion[]):MetricResult{const v=numericValues(widget,data,questions); if(!v.length)return kpi(widget,null,0,"percent"); const count=widget.metric==="promoters_percent"?v.filter(n=>n>=9).length:widget.metric==="passives_percent"?v.filter(n=>n>=7&&n<=8).length:v.filter(n=>n<=6).length; return kpi(widget,count/v.length*100,v.length,"percent");}
function resolveAverageTrend(widget:DashboardWidget,data:ExtractedResponseData):MetricResult{const entries=widget.question_id?data.entriesByQuestion?.get(widget.question_id)??[]:[]; const groups=new Map<string,number[]>(); for(const e of entries){const n=Number(e.value); if(!Number.isFinite(n))continue; const key=localDateKey(e.createdAt); groups.set(key,[...(groups.get(key)??[]),n]);} return {kind:"trend",points:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([period,v])=>({period,value:v.reduce((a,b)=>a+b,0)/v.length}))};}
function resolveTopTerms(widget:DashboardWidget,data:ExtractedResponseData):MetricResult{const stop=new Set(["para","como","muito","mais","estava","está","com","uma","que","não","foi","por","dos","das","era","sou","minha","meu"]); const counts=new Map<string,number>(); let sample=0; for(const raw of values(widget,data)){if(typeof raw!=="string"||!raw.trim())continue;sample++; for(const term of raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").split(/[^a-z0-9]+/).filter(t=>t.length>3&&!stop.has(t))) counts.set(term,(counts.get(term)??0)+1);} const rows=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,10); return {kind:"distribution",labels:rows.map(r=>r[0]),values:rows.map(r=>r[1]),percentages:rows.map(r=>sample?r[1]/sample:0),total:sample,emptyMessage:"Ainda não há comentários para analisar."};}
