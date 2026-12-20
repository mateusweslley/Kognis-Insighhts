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

import type { MetricResult } from "@/lib/dashboard-metric-resolver";
import type { DashboardVisualization } from "@/types/dashboard";

type WidgetRendererProps = {
  metric: MetricResult;
  visualization: DashboardVisualization;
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

export function WidgetRenderer({ metric, visualization }: WidgetRendererProps) {
  if (metric.kind === "kpi") return <KpiRenderer metric={metric} />;
  if (metric.kind === "comments") return <div><div className="space-y-3">{metric.items.length ? metric.items.map((item,i)=><blockquote key={`${item.createdAt}-${i}`} className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-text-secondary">“{item.text}”</blockquote>) : <p className="text-sm text-muted-foreground">Ainda não há comentários.</p>}</div><SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} /></div>;

  if (metric.kind === "distribution") {
    const data = metric.labels.map((label, index) => ({
      name: label,
      value: metric.values[index] ?? 0,
      pct: metric.percentages?.[index] ?? 0,
    }));

    const noValidResponses = metric.total === 0 && Boolean(metric.emptyMessage);
    const choices = (
      <DistributionTable data={data} showPercentages={metric.percentages !== undefined} />
    );

    if (noValidResponses) {
      return (
        <div>
          <p className="mb-2 text-sm text-muted-foreground">{metric.emptyMessage}</p>
          {choices}
        </div>
      );
    }

    if (visualization === "pie") {
      return (
        <div>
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
          {choices}
        </div>
      );
    }

    if (visualization === "table") {
      return choices;
    }

    return (
      <div>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 14)} />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(value, _name, item) => [`${value} (${formatPercent(item.payload.pct)})`, "Quantidade"]} />
            <Bar dataKey="value" fill="#7c3aed" />
          </BarChart>
        </ResponsiveContainer>
        {choices}
      </div>
    );
  }

  if (metric.kind === "trend") {
    const data = metric.points.map((point) => ({ name: point.period, value: point.value }));

    if (visualization === "bar") {
      return (
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 12)} />
            <YAxis allowDecimals={false} />
            <Tooltip formatter={(value) => [formatMetricValue(Number(value)), "Valor"]} />
            <Bar dataKey="value" fill="#7c3aed" />
          </BarChart>
        </ResponsiveContainer>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 12)} />
          <YAxis allowDecimals={false} />
          <Tooltip formatter={(value) => [formatMetricValue(Number(value)), "Valor"]} />
          <Line type="monotone" dataKey="value" stroke="#7c3aed" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (metric.kind === "topics") {
    const data = metric.items.map((item) => ({
      name: item.topic ?? "Sem tópico",
      count: item.count,
    }));

    if (visualization === "table") {
      return (
        <table className="w-full text-sm text-text-primary">
          <thead>
            <tr className="border-b border-border text-left text-text-secondary">
              <th className="py-2 pr-2 font-medium">Tópico</th>
              <th className="py-2 font-medium">Respostas</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.name} className="border-b border-border">
                <td className="py-2 pr-2">{row.name}</td>
                <td className="py-2">{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" {...readableXAxisProps} tickFormatter={(value: string) => truncateAxisLabel(value, 14)} />
          <YAxis allowDecimals={false} />
          <Tooltip formatter={(value) => [formatMetricValue(Number(value)), "Valor"]} />
          <Bar dataKey="count" fill="#7c3aed" />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return null;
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

export function formatMetricValue(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(value);
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value);
}

function SampleNote({sampleSize,confidenceLabel}:{sampleSize?:number;confidenceLabel?:string}){return sampleSize===undefined?null:<p className="mt-3 text-xs text-muted-foreground">n={sampleSize}{confidenceLabel?` · confiança ${confidenceLabel.toLowerCase()}`:""}</p>}
function KpiRenderer({metric}:{metric:Extract<MetricResult,{kind:"kpi"}>}) {
  const formatted = metric.value === null ? "—" : metric.format === "percent" ? `${new Intl.NumberFormat("pt-BR",{maximumFractionDigits:0}).format(metric.value)}%` : metric.format === "balance" ? `${metric.value>0?"+":""}${new Intl.NumberFormat("pt-BR",{maximumFractionDigits:0}).format(metric.value)}` : formatMetricValue(metric.value);
  return <div className="flex flex-col justify-center"><p className="text-4xl font-bold tracking-tight text-text-primary">{formatted}</p><p className="mt-1 text-sm text-muted-foreground">{metric.label}</p><SampleNote sampleSize={metric.sampleSize} confidenceLabel={metric.confidenceLabel} /></div>;
}
