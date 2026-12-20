"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BarChart3,
  Gauge,
  HeartPulse,
  MessageSquareText,
  Percent,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import * as React from "react";

import type { MetricResult, MetricSegment } from "@/lib/dashboard-metric-resolver";
import { metricTone, type WidgetTone } from "@/lib/dashboard-widget-presentation";
import type { DashboardMetric, DashboardVisualization } from "@/types/dashboard";

type WidgetRendererProps = {
  metric: MetricResult;
  visualization: DashboardVisualization;
  /** Tipo da análise, para cor semântica/ícone consistentes com a Visão geral. */
  metricType?: DashboardMetric;
};

/**
 * Eixo X legível no mobile: o Recharts pula rótulos que não cabem
 * (preserveStartEnd + minTickGap) em vez de sobrepor, com fonte menor e
 * leve inclinação. O texto completo continua na tabela e no tooltip.
 */
const readableXAxisProps = {
  interval: "preserveStartEnd",
  minTickGap: 28,
  tick: { fontSize: 11 },
  tickMargin: 8,
  angle: -24,
  textAnchor: "end",
  height: 48,
} as const;

export function truncateAxisLabel(label: string, maxLength = 14): string {
  const text = String(label ?? "");
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

const pieColors = ["#7c3aed", "#22c55e", "#f59e0b", "#38bdf8", "#f97316", "#ef4444"];

const toneClasses: Record<WidgetTone, { chip: string; bar: string; text: string }> = {
  brand: { chip: "bg-brand-soft text-brand", bar: "bg-brand", text: "text-brand" },
  success: { chip: "bg-success-soft text-success", bar: "bg-success", text: "text-success" },
  warning: { chip: "bg-warning-soft text-warning", bar: "bg-warning", text: "text-warning" },
  danger: { chip: "bg-danger-soft text-danger", bar: "bg-danger", text: "text-danger" },
  neutral: { chip: "bg-surface-muted text-muted-foreground", bar: "bg-muted-foreground", text: "text-muted-foreground" },
};

function metricIcon(metricType?: DashboardMetric): React.ReactNode {
  const className = "h-4 w-4";
  switch (metricType) {
    case "nps":
    case "balance":
      return <HeartPulse className={className} />;
    case "response_count":
    case "answered_count":
    case "text_volume":
      return <Users className={className} />;
    case "average":
    case "median":
      return <Star className={className} />;
    case "trend":
    case "average_trend":
      return <TrendingUp className={className} />;
    case "recent_comments":
    case "top_terms":
      return <MessageSquareText className={className} />;
    case "positive_percent":
    case "negative_percent":
    case "promoters_percent":
    case "passives_percent":
    case "detractors_percent":
    case "completion_rate":
    case "contact_coverage":
    case "top_option_share":
      return <Percent className={className} />;
    case "distribution":
    case "ranking":
    case "top_topics":
      return <BarChart3 className={className} />;
    default:
      return <Gauge className={className} />;
  }
}

export function WidgetRenderer({ metric, visualization, metricType }: WidgetRendererProps) {
  if (metric.kind === "kpi") return <KpiRenderer metric={metric} metricType={metricType} />;

  if (metric.kind === "comments") return <CommentsRenderer metric={metric} />;

  if (metric.kind === "distribution") {
    const data = metric.labels.map((label, index) => ({
      name: label,
      value: metric.values[index] ?? 0,
      pct: metric.percentages?.[index] ?? 0,
    }));
    const noValidResponses = metric.total === 0 && Boolean(metric.emptyMessage);

    return (
      <div className="flex h-full flex-col">
        {metric.insight && !noValidResponses ? <InsightLine>{metric.insight}</InsightLine> : null}
        {noValidResponses ? (
          <>
            <EmptyText>{metric.emptyMessage}</EmptyText>
            <div className="mt-3">
              <DistributionTable data={data} showPercentages={metric.percentages !== undefined} />
            </div>
          </>
        ) : visualization === "pie" ? (
          <>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70}>
                  {data.map((entry, index) => (
                    <Cell key={entry.name} fill={pieColors[index % pieColors.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, _name, item) => [`${value} (${formatPercent(item.payload.pct)})`, "Quantidade"]} />
              </PieChart>
            </ResponsiveContainer>
            <DistributionTable data={data} showPercentages={metric.percentages !== undefined} />
          </>
        ) : visualization === "table" ? (
          <div className="mt-1">
            <DistributionTable data={data} showPercentages={metric.percentages !== undefined} />
          </div>
        ) : (
          <RankedBars
            rows={data.map((row) => ({
              label: row.name,
              value: row.value,
              percent: row.pct * 100,
              tone: distributionTone(row.name),
            }))}
          />
        )}
        <SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} />
      </div>
    );
  }

  if (metric.kind === "trend") {
    const data = metric.points.map((point) => ({ name: shortPeriod(point.period), value: point.value }));
    return (
      <div className="flex h-full flex-col">
        {metric.insight ? <InsightLine>{metric.insight}</InsightLine> : null}
        {data.length ? (
          <div className="mt-2">
            <ResponsiveContainer width="100%" height={190}>
              {visualization === "bar" ? (
                <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 12)} />
                  <YAxis allowDecimals={false} domain={[0, "auto"]} tickCount={5} />
                  <Tooltip formatter={(value) => [formatMetricValue(Number(value)), metric.unit ?? "Valor"]} />
                  <Bar dataKey="value" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : (
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 12)} />
                  <YAxis allowDecimals={false} domain={[0, "auto"]} tickCount={5} />
                  <Tooltip formatter={(value) => [formatMetricValue(Number(value)), metric.unit ?? "Valor"]} />
                  <Line type="linear" dataKey="value" stroke="#7c3aed" strokeWidth={2.5} dot={{ r: 2.5 }} />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyText>Sem série para mostrar ainda. A evolução aparece com as primeiras respostas.</EmptyText>
        )}
        <SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} />
      </div>
    );
  }

  if (metric.kind === "topics") {
    const total = metric.items.reduce((sum, item) => sum + item.count, 0);
    return (
      <div className="flex h-full flex-col">
        {metric.insight ? <InsightLine>{metric.insight}</InsightLine> : null}
        {metric.items.length ? (
          visualization === "table" ? (
            <table className="mt-2 w-full text-sm text-text-primary">
              <thead>
                <tr className="border-b border-border text-left text-text-secondary">
                  <th className="py-2 pr-2 font-medium">Tema</th>
                  <th className="py-2 pr-2 font-medium">Respostas</th>
                  <th className="py-2 font-medium">Média</th>
                </tr>
              </thead>
              <tbody>
                {metric.items.map((row) => (
                  <tr key={row.topic ?? "sem-topico"} className="border-b border-border">
                    <td className="py-2 pr-2">{row.topic ?? "Sem tema"}</td>
                    <td className="py-2 pr-2">{row.count}</td>
                    <td className="py-2">{row.avgRating === null ? "—" : `${formatMetricValue(row.avgRating)}/5`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <RankedBars
              rows={[...metric.items]
                .sort((a, b) => b.count - a.count)
                .map((item) => ({
                  label: item.topic ?? "Sem tema",
                  value: item.count,
                  percent: total ? (item.count / total) * 100 : 0,
                  detail: item.avgRating === null ? undefined : `média ${formatMetricValue(item.avgRating)}/5`,
                  tone: "brand" as WidgetTone,
                }))}
            />
          )
        ) : (
          <EmptyText>Configure temas nas perguntas para enxergar onde as respostas se concentram.</EmptyText>
        )}
        <SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} />
      </div>
    );
  }

  return null;
}

function CommentsRenderer({ metric }: { metric: Extract<MetricResult, { kind: "comments" }> }) {
  const [visibleCount, setVisibleCount] = React.useState(8);
  const visible = metric.items.slice(0, visibleCount);
  const hidden = metric.sampleSize - visible.length;
  return (
    <div className="flex h-full flex-col">
      {metric.insight ? <InsightLine>{metric.insight}</InsightLine> : null}
      <div className="mt-3 space-y-3">
        {visible.length ? visible.map((item, i) => (
          <blockquote key={`${item.createdAt}-${i}`} className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">
            “{item.text}”
            <footer className="mt-1 text-xs text-muted-foreground">{formatDate(item.createdAt)}</footer>
          </blockquote>
        )) : <EmptyText>Ainda não há comentários. Eles aparecem aqui assim que os clientes escreverem.</EmptyText>}
      </div>
      {metric.sampleSize > visible.length ? (
        <p className="mt-3 text-xs font-medium text-muted-foreground">
          Mostrando {visible.length} de {metric.sampleSize} comentários, do mais recente ao mais antigo.
        </p>
      ) : null}
      {hidden > 0 && visibleCount < metric.items.length ? (
        <button type="button" onClick={() => setVisibleCount((count) => count + 8)} className="mt-2 self-start text-sm font-semibold text-brand hover:underline">
          Ver mais comentários
        </button>
      ) : visibleCount > 8 ? (
        <button type="button" onClick={() => setVisibleCount(8)} className="mt-2 self-start text-sm font-semibold text-brand hover:underline">
          Ver menos
        </button>
      ) : null}
      <SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} />
    </div>
  );
}

function KpiRenderer({
  metric,
  metricType,
}: {
  metric: Extract<MetricResult, { kind: "kpi" }>;
  metricType?: DashboardMetric;
}) {
  const formatted =
    metric.value === null
      ? "—"
      : metric.format === "percent"
        ? `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(metric.value)}%`
        : metric.format === "balance"
          ? `${metric.value > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(metric.value)}`
          : formatMetricValue(metric.value);
  const tone = metricType ? metricTone(metricType, metric.value) : "brand";
  const classes = toneClasses[tone];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${classes.chip}`}>
          {metricIcon(metricType)}
          {metric.label}
        </span>
        {metric.periodLabel ? (
          <span className="text-xs font-medium text-muted-foreground">{metric.periodLabel}</span>
        ) : null}
      </div>

      <p className="mt-4 text-5xl font-bold tracking-tight text-text-primary">
        {formatted}
        {metric.unit && metric.value !== null ? (
          <span className="ml-1.5 text-lg font-semibold text-muted-foreground">{metric.unit}</span>
        ) : null}
      </p>
      {metric.detail ? <p className="mt-2 text-sm font-medium text-text-secondary">{metric.detail}</p> : null}
      {metric.comparison ? (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <TrendingUp className={`h-4 w-4 ${classes.text}`} />
          {metric.comparison}
        </p>
      ) : null}

      {metric.segments?.length ? <SegmentBar segments={metric.segments} /> : null}
      {metric.sparkline?.length ? <Sparkline points={metric.sparkline} tone={tone} /> : null}

      {metric.interpretation ? (
        <p className="mt-4 whitespace-normal break-words rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">
          {metric.interpretation}
        </p>
      ) : null}
      <SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} />
    </div>
  );
}

function SegmentBar({ segments }: { segments: MetricSegment[] }) {
  return (
    <div className="mt-5">
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-surface-muted"
        role="img"
        aria-label={segments.map((s) => `${s.label}: ${Math.round(s.percent)}%`).join(", ")}
      >
        {segments.map((segment) => (
          <div
            key={segment.label}
            className={`h-full ${toneClasses[segment.tone].bar}`}
            style={{ width: `${Math.max(0, Math.min(100, segment.percent))}%` }}
          />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-text-secondary">
              <span className={`h-2 w-2 rounded-full ${toneClasses[segment.tone].bar}`} aria-hidden="true" />
              {segment.label}
            </span>
            <strong className="text-text-primary">
              {Math.round(segment.percent)}% <span className="font-normal text-muted-foreground">· {segment.count}</span>
            </strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Sparkline({
  points,
  tone,
}: {
  points: Array<{ period: string; value: number }>;
  tone: WidgetTone;
}) {
  const max = Math.max(1, ...points.map((point) => point.value));
  return (
    <div className="mt-5">
      <div
        className="flex h-16 items-end gap-1"
        role="img"
        aria-label={`Evolução diária: ${points.map((p) => `${shortPeriod(p.period)} ${p.value}`).join(", ")}`}
      >
        {points.map((point) => (
          <div
            key={point.period}
            title={`${formatDate(point.period)}: ${point.value}`}
            className={`min-w-0 flex-1 rounded-t-md ${point.value ? toneClasses[tone].bar : "bg-surface-muted"}`}
            style={{ height: `${Math.max(8, (point.value / max) * 56)}px` }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{shortPeriod(points[0].period)}</span>
        <span>respostas por dia</span>
        <span>{shortPeriod(points[points.length - 1].period)}</span>
      </div>
    </div>
  );
}

type RankedRow = { label: string; value: number; percent: number; detail?: string; tone: WidgetTone };

function RankedBars({ rows }: { rows: RankedRow[] }) {
  return (
    <div className="mt-4 space-y-3.5">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold text-text-primary">{row.label}</span>
            <span className="shrink-0 text-muted-foreground">
              {row.value} · {Math.round(row.percent)}%
              {row.detail ? ` · ${row.detail}` : ""}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
            <div
              className={`h-full rounded-full ${toneClasses[row.tone].bar}`}
              style={{ width: `${Math.max(0, Math.min(100, row.percent))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function distributionTone(label: string): WidgetTone {
  const normalized = label.toLowerCase();
  if (normalized.includes("promotores") || normalized.includes("positivas")) return "success";
  if (normalized.includes("neutr")) return "warning";
  if (normalized.includes("detratores") || normalized.includes("negativas")) return "danger";
  const numeric = Number(label.replace("★", ""));
  if (Number.isFinite(numeric) && label.replace("★", "").trim() !== "") {
    if (numeric >= 9 || numeric === 5 || numeric === 4) return "success";
    if (numeric >= 7 || numeric === 3) return "warning";
    if (numeric <= 6) return "danger";
  }
  return "brand";
}

type DistributionRow = { name: string; value: number; pct: number };

function DistributionTable({
  data,
  showPercentages,
}: {
  data: DistributionRow[];
  showPercentages: boolean;
}) {
  return (
    <table className="w-full text-sm text-text-primary">
      <thead>
        <tr className="border-b border-border text-left text-text-secondary">
          <th className="py-2 pr-2 font-medium">Opção</th>
          <th className="py-2 pr-2 font-medium">Quantidade</th>
          {showPercentages && <th className="py-2 font-medium">Percentual</th>}
        </tr>
      </thead>
      <tbody>
        {data.map((row) => (
          <tr key={row.name} className="border-b border-border">
            <td className="py-2 pr-2">{row.name}</td>
            <td className="py-2 pr-2">{row.value}</td>
            {showPercentages && <td className="py-2">{formatPercent(row.pct)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function InsightLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-brand-soft/60 px-4 py-3 text-sm font-medium leading-6 text-text-primary">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
      <span>{children}</span>
    </p>
  );
}

function EmptyText({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-muted-foreground">
      {children}
    </p>
  );
}

export function formatMetricValue(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value);
}

function shortPeriod(period: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(
      new Date(`${period}T12:00:00Z`),
    );
  }
  return period;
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

function SampleNote({
  sampleSize,
  confidenceLabel,
}: {
  sampleSize?: number;
  confidenceLabel?: string;
}) {
  if (sampleSize === undefined) return null;
  return (
    <p className="mt-auto pt-4 text-xs font-medium text-muted-foreground">
      n={sampleSize}
      {confidenceLabel ? ` · confiança ${confidenceLabel.toLowerCase()}` : ""}
      {sampleSize < 10 ? " · amostra insuficiente para concluir" : sampleSize < 30 ? " · leia como sinal inicial" : ""}
    </p>
  );
}
