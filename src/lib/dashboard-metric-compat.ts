// Catálogo de análises por tipo de pergunta. Recomendadas primeiro; avançadas
// continuam acessíveis sem transformar o builder numa parede de opções.
import type { DashboardMetric, DashboardVisualization } from "@/types/dashboard";
import type { SurveyQuestion, SurveyQuestionType } from "@/types/survey-question";

export type DashboardMetricOption = {
  metric: DashboardMetric;
  label: string;
  description: string;
  group: "recommended" | "advanced";
};

const option = (metric: DashboardMetric, label: string, description: string, group: DashboardMetricOption["group"] = "advanced"): DashboardMetricOption => ({ metric, label, description, group });

export const dashboardMetricCatalog: Record<DashboardMetric, DashboardMetricOption> = {
  response_count: option("response_count", "Quantidade de respostas", "Volume total recebido na pesquisa.", "recommended"),
  answered_count: option("answered_count", "Respostas nesta pergunta", "Quantas pessoas responderam esta pergunta.", "recommended"),
  completion_rate: option("completion_rate", "Taxa de resposta da pergunta", "Percentual das respostas que preencheram esta pergunta."),
  average: option("average", "Média", "Valor médio das respostas válidas.", "recommended"),
  median: option("median", "Mediana", "Valor central, menos sensível a extremos."),
  sum: option("sum", "Soma", "Total acumulado dos valores."),
  minimum: option("minimum", "Menor valor", "Menor valor válido recebido."),
  maximum: option("maximum", "Maior valor", "Maior valor válido recebido."),
  distribution: option("distribution", "Distribuição", "Como as respostas se espalham entre as opções/valores.", "recommended"),
  ranking: option("ranking", "Ranking", "Opções ordenadas da mais para a menos escolhida.", "recommended"),
  top_option_share: option("top_option_share", "Participação da opção líder", "Percentual da opção mais escolhida."),
  positive_percent: option("positive_percent", "Percepção positiva", "Percentual de notas 4–5.", "recommended"),
  negative_percent: option("negative_percent", "Percepção negativa", "Percentual de notas 1–2."),
  balance: option("balance", "Saldo de percepção", "Positivas menos negativas, de -100 a +100.", "recommended"),
  trend: option("trend", "Evolução do volume", "Quantidade de respostas ao longo do tempo.", "recommended"),
  average_trend: option("average_trend", "Evolução da média", "Média da pergunta ao longo do tempo."),
  nps: option("nps", "NPS", "Promotores menos detratores na escala 0–10.", "recommended"),
  promoters_percent: option("promoters_percent", "Promotores", "Percentual de notas 9–10."),
  passives_percent: option("passives_percent", "Neutros", "Percentual de notas 7–8."),
  detractors_percent: option("detractors_percent", "Detratores", "Percentual de notas 0–6."),
  text_volume: option("text_volume", "Volume de comentários", "Quantidade de textos recebidos.", "recommended"),
  recent_comments: option("recent_comments", "Comentários recentes", "Últimos textos, para leitura qualitativa.", "recommended"),
  top_terms: option("top_terms", "Termos mais citados", "Palavras frequentes, sem inferir sentimento."),
  contact_coverage: option("contact_coverage", "Cobertura de contato", "Percentual que deixou este dado; não expõe valores.", "recommended"),
  top_topics: option("top_topics", "Principais temas", "Volume por tema configurado nas perguntas.", "recommended"),
};

const metricsByQuestionType: Record<SurveyQuestionType, DashboardMetric[]> = {
  rating: ["average", "balance", "positive_percent", "distribution", "average_trend", "answered_count", "completion_rate", "median", "negative_percent", "trend"],
  rating_10: ["nps", "average", "distribution", "average_trend", "answered_count", "completion_rate", "median", "promoters_percent", "passives_percent", "detractors_percent", "trend"],
  number: ["average", "median", "distribution", "average_trend", "answered_count", "completion_rate", "sum", "minimum", "maximum", "trend"],
  single_choice: ["distribution", "ranking", "top_option_share", "answered_count", "completion_rate", "trend"],
  short_text: ["recent_comments", "text_volume", "top_terms", "answered_count", "completion_rate", "trend"],
  long_text: ["recent_comments", "text_volume", "top_terms", "answered_count", "completion_rate", "trend"],
  full_name: ["contact_coverage", "answered_count", "completion_rate", "trend"],
  email: ["contact_coverage", "answered_count", "completion_rate", "trend"],
  phone: ["contact_coverage", "answered_count", "completion_rate", "trend"],
};

export const surveyLevelMetrics: DashboardMetric[] = ["response_count", "trend", "top_topics"];
const visualizationsByMetric: Record<DashboardMetric, DashboardVisualization[]> = {
  // KPI aqui é o indicador rico (contexto, faixas/evolução e leitura), não
  // um número solto. Quando a série/faixas contam a história melhor, barras
  // e linha também ficam disponíveis.
  response_count:["kpi","bar","line"], answered_count:["kpi","bar","line"], completion_rate:["kpi"], average:["kpi","bar","line"], median:["kpi"], sum:["kpi"], minimum:["kpi"], maximum:["kpi"],
  distribution:["bar","pie","table"], ranking:["bar","table"], top_option_share:["kpi","bar"], positive_percent:["kpi","bar"], negative_percent:["kpi","bar"], balance:["kpi","bar"],
  trend:["line","bar"], average_trend:["line","bar"], nps:["kpi","bar"], promoters_percent:["kpi","bar"], passives_percent:["kpi","bar"], detractors_percent:["kpi","bar"],
  text_volume:["kpi","bar","line"], recent_comments:["table"], top_terms:["bar","table"], contact_coverage:["kpi"], top_topics:["bar","table"],
};
export const dashboardMetricLabels = Object.fromEntries(Object.values(dashboardMetricCatalog).map((o)=>[o.metric,o.label])) as Record<DashboardMetric,string>;
export const dashboardVisualizationLabels: Record<DashboardVisualization,string> = { kpi:"Indicador (KPI)", bar:"Barras", pie:"Pizza", line:"Linha", table:"Tabela" };
export function getAvailableMetricsForQuestion(question: SurveyQuestion): DashboardMetric[] { return metricsByQuestionType[question.type] ?? []; }
export function getMetricOptionsForQuestion(question: SurveyQuestion): DashboardMetricOption[] { return getAvailableMetricsForQuestion(question).map((m)=>dashboardMetricCatalog[m]); }
export function getAvailableMetricsForSurvey(): DashboardMetric[] { return surveyLevelMetrics; }
export function getMetricOptionsForSurvey(): DashboardMetricOption[] { return surveyLevelMetrics.map((m)=>dashboardMetricCatalog[m]); }
export function getAvailableVisualizationsForMetric(metric: DashboardMetric): DashboardVisualization[] { return visualizationsByMetric[metric] ?? ["kpi"]; }
export function isMetricAvailableForQuestion(metric: DashboardMetric, question: SurveyQuestion): boolean { return getAvailableMetricsForQuestion(question).includes(metric); }
export function isVisualizationValidForMetric(metric: DashboardMetric, visualization: DashboardVisualization): boolean { return getAvailableVisualizationsForMetric(metric).includes(visualization); }
