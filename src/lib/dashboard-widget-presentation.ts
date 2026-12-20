// Sistema único de apresentação dos widgets personalizados.
//
// A Visão geral é a referência visual da Kognis: dado primeiro, contexto
// sempre visível e nenhum card grande com um número solto. Este módulo é a
// fonte única de tamanhos recomendados e avisos de tamanho para o builder,
// para o canvas e para os templates — sem schema novo (width/height já
// existem em dashboard_widgets).

import { dashboardMetricLabels } from "@/lib/dashboard-metric-compat";
import type { DashboardMetric, DashboardVisualization } from "@/types/dashboard";

export type WidgetSizeId = "compact" | "standard" | "wide" | "tall" | "feature";

export type WidgetSize = {
  id: WidgetSizeId;
  label: string;
  description: string;
  width: number;
  height: number;
};

export const widgetSizes: WidgetSize[] = [
  { id: "compact", label: "Compacto", description: "Um indicador com contexto, sem sobrar espaço.", width: 1, height: 1 },
  { id: "standard", label: "Padrão", description: "Indicador rico ou gráfico simples com leitura.", width: 1, height: 2 },
  { id: "wide", label: "Amplo", description: "Gráfico ou distribuição com respiro horizontal.", width: 2, height: 1 },
  { id: "tall", label: "Alto", description: "Lista, comentários ou ranking mais longo.", width: 1, height: 3 },
  { id: "feature", label: "Destaque", description: "Análise principal do dashboard.", width: 2, height: 2 },
];

export function widgetSizeById(id: WidgetSizeId): WidgetSize {
  return widgetSizes.find((size) => size.id === id) ?? widgetSizes[1];
}

export function widgetSizeFromDimensions(width: number, height: number): WidgetSize {
  const exact = widgetSizes.find((size) => size.width === width && size.height === height);
  if (exact) return exact;
  // Widgets antigos nasceram 1×1; qualquer dimensão desconhecida cai no
  // tamanho mais próximo em área para não quebrar o layout.
  const area = Math.max(1, width) * Math.max(1, height);
  return [...widgetSizes].sort(
    (a, b) => Math.abs(a.width * a.height - area) - Math.abs(b.width * b.height - area),
  )[0];
}

const richKpiMetrics = new Set<DashboardMetric>([
  "nps",
  "response_count",
  "answered_count",
  "text_volume",
  "average",
  "balance",
  "positive_percent",
  "negative_percent",
  "promoters_percent",
  "passives_percent",
  "detractors_percent",
  "completion_rate",
  "contact_coverage",
  "top_option_share",
]);

export function recommendedWidgetSize(
  metric: DashboardMetric,
  visualization: DashboardVisualization,
): WidgetSize {
  if (metric === "recent_comments") return widgetSizeById("tall");
  if (visualization === "table") return widgetSizeById("wide");
  if (visualization === "bar" || visualization === "line" || visualization === "pie") {
    return widgetSizeById("wide");
  }
  if (metric === "distribution" || metric === "ranking" || metric === "top_topics" || metric === "top_terms") {
    return widgetSizeById("wide");
  }
  // KPI rico (NPS com faixas, respostas com evolução, média com escala…)
  // precisa de altura para contexto; KPI simples fica compacto.
  return richKpiMetrics.has(metric) ? widgetSizeById("standard") : widgetSizeById("compact");
}

export function widgetSizeWarning(
  metric: DashboardMetric,
  visualization: DashboardVisualization,
  size: WidgetSize,
): string | null {
  const recommended = recommendedWidgetSize(metric, visualization);
  const area = size.width * size.height;
  const recommendedArea = recommended.width * recommended.height;

  if (area < recommendedArea) {
    return `Este tamanho pode ficar apertado e ilegível. Para esta análise, recomendamos “${recommended.label}”.`;
  }
  if (area > recommendedArea * 2) {
    return `Este tamanho pode deixar o card vazio. Para esta análise, recomendamos “${recommended.label}”.`;
  }
  if (
    (visualization === "bar" || visualization === "line" || visualization === "pie") &&
    size.width < 2
  ) {
    return "Gráficos respiram melhor no tamanho Amplo ou Destaque.";
  }
  return null;
}

/** Classes de grade/min-altura compartilhadas por canvas e prévia. */
export function widgetGridClasses(size: WidgetSize): string {
  const width =
    size.width >= 3
      ? "sm:col-span-2 xl:col-span-3"
      : size.width === 2
        ? "sm:col-span-2"
        : "";
  const minHeight =
    size.height >= 3 ? "min-h-[30rem]" : size.height === 2 ? "min-h-[21rem]" : "min-h-[13.5rem]";
  return `${width} ${minHeight}`.trim();
}

const genericWidgetTitles = new Set([
  "", "analise", "metrica", "metricas", "opcao", "opcoes", "comentario",
  "comentarios", "resposta", "respostas", "avaliacao", "evolucao",
  "nova analise", "novo widget", "widget", "dashboard", "kpi",
  "indicador", "grafico", "tabela", "sem titulo",
]);

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}

/** Título legado genérico não é apagado do banco: a exibição usa o nome
 * semântico da análise e o builder sugere esse nome ao salvar. Título
 * personalizado útil é preservado exatamente como o usuário escreveu. */
export function isGenericWidgetTitle(title: string | null | undefined): boolean {
  return genericWidgetTitles.has(normalizeTitle(title ?? ""));
}

export function displayWidgetTitle(
  title: string | null | undefined,
  metric: DashboardMetric,
): string {
  const trimmed = title?.trim() ?? "";
  return isGenericWidgetTitle(trimmed) ? dashboardMetricLabels[metric] : trimmed;
}

/** Rótulos do seletor: dashboards homônimos ganham data de criação (ou
 * número, se a data também coincidir) sem renomear nada no banco. */
export function dashboardSelectLabels(
  dashboards: Array<{ name: string; created_at?: string | null }>,
): string[] {
  const counts = new Map<string, number>();
  for (const dashboard of dashboards) {
    const key = normalizeTitle(dashboard.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  return dashboards.map((dashboard) => {
    const key = normalizeTitle(dashboard.name);
    if ((counts.get(key) ?? 0) < 2) return dashboard.name;
    const occurrence = (seen.get(key) ?? 0) + 1;
    seen.set(key, occurrence);
    const created = dashboard.created_at ? new Date(dashboard.created_at) : null;
    if (created && Number.isFinite(created.getTime())) {
      const date = new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Fortaleza",
      }).format(created);
      return `${dashboard.name} · criado em ${date}`;
    }
    return `${dashboard.name} (${occurrence})`;
  });
}

export type WidgetTone = "brand" | "success" | "warning" | "danger" | "neutral";

export function metricTone(metric: DashboardMetric, value: number | null): WidgetTone {
  if (value === null || !Number.isFinite(value)) return "neutral";
  switch (metric) {
    case "nps":
    case "balance":
      return value >= 40 ? "success" : value >= 0 ? "warning" : "danger";
    case "positive_percent":
    case "promoters_percent":
    case "completion_rate":
    case "contact_coverage":
      return value >= 70 ? "success" : value >= 40 ? "warning" : "danger";
    case "negative_percent":
    case "detractors_percent":
      return value <= 10 ? "success" : value <= 30 ? "warning" : "danger";
    case "average":
      return "brand";
    default:
      return "brand";
  }
}
