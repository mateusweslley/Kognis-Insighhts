"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Gift,
  HeartPulse,
  MessageSquareText,
  RotateCcw,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import type { DashboardKpiSnapshot } from "@/lib/dashboard-kpi-snapshot";
import { localDateKey, type DashboardPeriodPreset } from "@/lib/dashboard-period";
import {
  buildDashboardPeriodQuery,
  customPeriodError,
  evolutionAxisLabels,
  parseDashboardPeriodUrlState,
  syncDashboardPeriodUrlState,
  type DashboardPeriodUrlState,
} from "@/lib/dashboard-url-state";
import type { DashboardKpiComparison, DashboardKpiValue } from "@/lib/metrics/dashboard-kpis";
import type { DashboardInsights } from "@/lib/metrics/dashboard-insights";

const periodOptions: Array<{ value: DashboardPeriodPreset; label: string }> = [
  { value: "today", label: "Hoje" },
  { value: "this_week", label: "Esta semana" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "custom", label: "Personalizado" },
];

type DashboardKpiLoadState = "loading" | "ready" | "error";

const inFlight = new Map<string, Promise<DashboardKpiSnapshot>>();
export function loadDashboardKpiSnapshot(query = "preset=30"): Promise<DashboardKpiSnapshot> {
  const existing = inFlight.get(query); if (existing) return existing;
  const request = (async () => {
    const response = await fetch(`/api/dashboard/kpis?${query}`, { cache: "no-store" });
    const payload = await response.json().catch(() => null) as DashboardKpiSnapshot | { error?: string } | null;
    if (!response.ok) throw new Error(payload && "error" in payload && payload.error ? payload.error : "Falha ao carregar os indicadores.");
    if (!payload || !("kpis" in payload) || !payload.kpis?.current?.insights || typeof payload.primaryQuestionConfigurationUnavailable !== "boolean") throw new Error("Resposta inválida ao carregar os indicadores.");
    return payload;
  })();
  inFlight.set(query, request);
  void request.then(() => inFlight.delete(query), () => inFlight.delete(query));
  return request;
}

export function DashboardKpiPanel({ initialQuery = "" }: { initialQuery?: string }) {
  const today = localDateKey(new Date());
  const [periodState, setPeriodState] = useState<DashboardPeriodUrlState>(
    () => parseDashboardPeriodUrlState(initialQuery, today),
  );
  const [presetDraft, setPresetDraft] = useState<DashboardPeriodPreset>(periodState.preset);
  const [customStart, setCustomStart] = useState(periodState.customStart);
  const [customEnd, setCustomEnd] = useState(periodState.customEnd);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardKpiSnapshot | null>(null);
  const [snapshotQuery, setSnapshotQuery] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<DashboardKpiLoadState>("loading");
  const [retryAttempt, setRetryAttempt] = useState(0);
  const periodStateRef = useRef(periodState);
  const snapshotRef = useRef<DashboardKpiSnapshot | null>(null);
  const appliedQuery = useMemo(() => buildDashboardPeriodQuery(periodState), [periodState]);
  const isStale = snapshot !== null && snapshotQuery !== appliedQuery;
  const invalidCustomPeriod = customPeriodError(periodState, today);

  const applyPeriod = useCallback((next: DashboardPeriodUrlState) => {
    periodStateRef.current = next;
    setPeriodState(next);
    setPresetDraft(next.preset);
    setCustomStart(next.customStart);
    setCustomEnd(next.customEnd);
    setPeriodError(customPeriodError(next, today));
  }, [today]);

  const commitPeriod = useCallback((next: DashboardPeriodUrlState, mode: "push" | "replace" = "push") => {
    if (buildDashboardPeriodQuery(next) === buildDashboardPeriodQuery(periodStateRef.current)) return;
    applyPeriod(next);
    if (typeof window !== "undefined") {
      const url = periodUrl(next);
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    }
  }, [applyPeriod]);

  // URL como fonte de verdade também na remontagem/pageshow, não só em
  // popstate: voltar da análise profunda pode restaurar estado antigo.
  useEffect(() => {
    const syncFromLocation = () => {
      const next = syncDashboardPeriodUrlState(periodStateRef.current, window.location.search, today);
      applyPeriod(next);
      if (window.location.search && buildDashboardPeriodQuery(next) !== periodQueryFromSearch(window.location.search)) {
        window.history.replaceState(null, "", periodUrl(next));
      }
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("pageshow", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("pageshow", syncFromLocation);
    };
  }, [applyPeriod, today]);

  useEffect(() => {
    if (invalidCustomPeriod) {
      setLoadState(snapshotRef.current ? "ready" : "error");
      return;
    }
    let active = true;
    setLoadState("loading");
    void loadDashboardKpiSnapshot(appliedQuery).then(
      (data) => { if (active) { snapshotRef.current = data; setSnapshot(data); setSnapshotQuery(appliedQuery); setLoadState("ready"); } },
      () => { if (active) setLoadState("error"); },
    );
    return () => { active = false; };
  }, [invalidCustomPeriod, retryAttempt, appliedQuery]);

  const kpis = snapshot?.kpis ?? null;
  const insights = kpis?.current.insights ?? null;
  const hasError = !invalidCustomPeriod && (loadState === "error" || insights?.status === "error");

  return (
    <section className="space-y-4" aria-labelledby="dashboard-kpis-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-brand">Visão rápida</p>
          <h2 id="dashboard-kpis-heading" className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
            Como está a casa?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {invalidCustomPeriod
              ? kpis
                ? "Intervalo inválido · mostrando o período anterior até você ajustar De/Até."
                : "Intervalo inválido · ajuste De/Até para carregar os indicadores."
              : kpis
                ? `${isStale ? "Período anterior: " : ""}${formatPeriod(kpis.current.start, kpis.current.end)} · sinais para decidir em 30 segundos`
                : loadState === "error"
                  ? "Indicadores indisponíveis no momento."
                  : "Carregando os sinais da experiência…"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-44 space-y-1">
            <label htmlFor="dashboard-kpi-period" className="text-xs font-medium text-muted-foreground">Período</label>
            <Select id="dashboard-kpi-period" value={presetDraft} onChange={(event) => {
              const value = event.target.value as DashboardPeriodPreset;
              setPresetDraft(value);
              setPeriodError(null);
              if (value !== "custom") {
                commitPeriod({ preset: value, customStart, customEnd });
              }
            }}>
              {periodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </div>
          {presetDraft === "custom" ? <>
            <div className="space-y-1"><label htmlFor="dashboard-period-start" className="text-xs font-medium text-muted-foreground">De</label><Input id="dashboard-period-start" type="date" value={customStart} max={today} aria-invalid={Boolean(invalidCustomPeriod)} onChange={(e)=>setCustomStart(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="dashboard-period-end" className="text-xs font-medium text-muted-foreground">Até</label><Input id="dashboard-period-end" type="date" value={customEnd} max={today} aria-invalid={Boolean(invalidCustomPeriod)} onChange={(e)=>setCustomEnd(e.target.value)} /></div>
            <Button type="button" variant="secondary" onClick={() => {
              const error = customPeriodError({ preset: "custom", customStart, customEnd }, today);
              if (error) {
                setPeriodError(error);
                return;
              }
              commitPeriod({ preset: "custom", customStart, customEnd });
            }}>Aplicar</Button>
          </> : null}
          <Button asChild variant="secondary">
            <Link href={`/dashboard/analise-profunda?${appliedQuery}`}>Análise profunda <ArrowRight className="ml-1 h-4 w-4" /></Link>
          </Button>
          {hasError ? (
            <Button type="button" variant="secondary" onClick={() => setRetryAttempt((value) => value + 1)}>
              Tentar novamente
            </Button>
          ) : null}
        </div>
      </div>

      {invalidCustomPeriod || periodError ? <p role="alert" className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">{invalidCustomPeriod ?? periodError}</p> : null}
      {snapshot?.primaryQuestionConfigurationUnavailable ? (
        <p role="alert" className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
          A pergunta principal de avaliação não pôde ser validada. Confira a configuração da pesquisa para liberar a leitura de saúde.
        </p>
      ) : null}

      {loadState === "loading" && !snapshot ? <LoadingOverview /> : null}
      {loadState === "loading" && snapshot ? (
        <p className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
          Atualizando indicadores…{isStale ? " Os números abaixo ainda são do período anterior." : ""}
        </p>
      ) : null}
      {loadState === "error" && !invalidCustomPeriod ? (
        <Card className="border-danger/20 bg-danger-soft"><CardContent className="p-5 text-sm text-danger" role="alert">
          {snapshot ? "Não foi possível atualizar os indicadores. Os números abaixo são do período anterior." : "Não foi possível carregar os indicadores. Tente novamente."}
        </CardContent></Card>
      ) : null}
      {kpis && insights ? (
        <div aria-busy={loadState === "loading"} className={isStale ? "opacity-70 transition-opacity" : "transition-opacity"}>
          <OverviewContent insights={insights} responses={kpis.current.responsesReceived} />
        </div>
      ) : null}
    </section>
  );
}

function OverviewContent({ insights, responses }: { insights: DashboardInsights; responses: DashboardKpiValue }) {
  const healthTone = healthClasses(insights.health);
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden border-brand/15 shadow-card lg:col-span-2">
          <CardContent className="p-6 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  <HeartPulse className="h-4 w-4 text-brand" /> Saúde da experiência
                </p>
                <p className="mt-3 text-4xl font-bold tracking-tight text-text-primary sm:text-5xl">{insights.health}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {insights.sampleSize > 0
                    ? `Média ${formatNumber(insights.averageRating)}/5 · ${insights.sampleSize} respostas válidas · confiança ${insights.confidence.label.toLowerCase()}`
                    : "Ainda sem respostas válidas neste período."}
                </p>
              </div>
              <div className={`rounded-2xl px-4 py-3 text-right ${healthTone}`}>
                <p className="text-xs font-bold uppercase tracking-wide opacity-75">Saldo</p>
                <p className="text-3xl font-bold tracking-tight">{formatBalance(insights.balance)}</p>
                <p className="text-xs opacity-80">positivos − negativos</p>
              </div>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <MiniMetric label="Percepção positiva" value={formatPercent(insights.positivePercent)} />
              <MiniMetric label="Percepção negativa" value={formatPercent(insights.negativePercent)} />
              <MiniMetric label="Recebidas na empresa" value={responses.status === "value" ? formatInteger(responses.value) : "—"} />
            </div>
            {insights.confidence.level === "insufficient" ? (
              <p className="mt-4 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
                Amostra insuficiente para concluir. A Kognis mostra o caminho, mas ainda não julga a casa.
              </p>
            ) : insights.confidence.level === "low" ? (
              <p className="mt-4 text-sm text-muted-foreground">Confiança baixa: leia como sinal inicial, não como verdade fechada.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card className="border-brand/20 bg-brand-soft/60 shadow-card">
          <CardContent className="flex h-full flex-col p-6">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-brand">
              <Sparkles className="h-4 w-4" /> Insight principal
            </p>
            <h3 className="mt-3 text-xl font-bold leading-snug tracking-tight text-text-primary">{insights.insight.title}</h3>
            <p className="mt-3 text-sm leading-6 text-text-secondary">{insights.insight.evidence}</p>
            <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm font-medium leading-6 text-text-primary">{insights.insight.action}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-subtle">
          <CardContent className="p-5">
            <SectionTitle icon={<Star className="h-4 w-4" />} title="O que mais pesou" />
            {insights.causes.length ? (
              <div className="mt-4 space-y-4">
                {insights.causes.slice(0, 4).map((cause) => (
                  <div key={cause.label}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-text-primary">{cause.label}</span>
                      <span className="text-muted-foreground">{formatPercent(cause.sharePercent)} · {formatNumber(cause.averageRating)}/5</span>
                    </div>
                    <Bar value={cause.sharePercent} tone={cause.lowRatingCount > 0 && cause === insights.riskCause ? "bg-danger" : "bg-brand"} />
                    <p className="mt-1 text-xs text-muted-foreground">{cause.count} menções{cause.lowRatingCount ? <> · <Link className="font-semibold text-danger underline" href="/alertas">{cause.lowRatingCount} em notas baixas — abrir alertas</Link></> : ""}</p>
                  </div>
                ))}
              </div>
            ) : <EmptyText>Adicione a pergunta “O que mais pesou na sua nota?” para enxergar a causa.</EmptyText>}
          </CardContent>
        </Card>

        <Card className="shadow-subtle">
          <CardContent className="p-5">
            <SectionTitle icon={<RotateCcw className="h-4 w-4" />} title="Voltaria aqui?" />
            {insights.returnIntention.total ? (
              <>
                <p className="mt-4 text-4xl font-bold tracking-tight text-text-primary">{formatPercent(insights.returnIntention.yesPercent)}</p>
                <p className="mt-1 text-sm text-muted-foreground">disseram que voltariam · n={insights.returnIntention.total}</p>
                <div className="mt-5 space-y-3 text-sm">
                  <ReturnRow label="Sim" value={insights.returnIntention.yesPercent} tone="bg-success" />
                  <ReturnRow label="Talvez" value={insights.returnIntention.maybePercent} tone="bg-warning" />
                  <ReturnRow label="Não" value={insights.returnIntention.noPercent} tone="bg-danger" />
                </div>
              </>
            ) : <EmptyText>Sem respostas de intenção de retorno neste período.</EmptyText>}
          </CardContent>
        </Card>

        <Card className="shadow-subtle">
          <CardContent className="p-5">
            <SectionTitle icon={<Gift className="h-4 w-4" />} title="Cupons de retorno" />
            {insights.coupons.status === "error" ? (
              <EmptyText>Não foi possível carregar os cupons agora.</EmptyText>
            ) : (
              <>
                <p className="mt-4 text-4xl font-bold tracking-tight text-text-primary">{formatInteger(insights.coupons.issuedInPeriod)}</p>
                <p className="mt-1 text-sm text-muted-foreground">emitidos no período · {formatInteger(insights.coupons.redeemedInPeriod)} resgatados</p>
                <div className="mt-5 space-y-2 text-sm text-text-secondary">
                  <p>Taxa de resgate: <strong className="text-text-primary">{formatPercent(insights.coupons.redemptionPercent)}</strong></p>
                  <p>Campanhas ativas: <strong className="text-text-primary">{insights.coupons.activeCampaigns}</strong></p>
                  <p>{insights.coupons.activeCapTotal === null ? "Teto ativo não definido para todas as campanhas." : `${formatInteger(insights.coupons.activeIssuedTotal)} de ${formatInteger(insights.coupons.activeCapTotal)} cupons do teto ativo já emitidos.`}</p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-subtle">
          <CardContent className="p-5">
            <SectionTitle icon={<TrendingUp className="h-4 w-4" />} title="Evolução e distribuição" />
            <EvolutionChart insights={insights} />
            <div className="mt-5 space-y-2">
              {insights.distribution.map((item) => (
                <div key={item.rating} className="grid grid-cols-[2rem_1fr_4.5rem] items-center gap-3 text-sm">
                  <span className="font-semibold text-text-primary">{item.rating}★</span>
                  <Bar value={item.percent} tone={item.rating >= 4 ? "bg-success" : item.rating === 3 ? "bg-warning" : "bg-danger"} />
                  <span className="text-right text-muted-foreground">{formatPercent(item.percent)} · {item.count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-subtle">
          <CardContent className="p-5">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle icon={<AlertTriangle className="h-4 w-4" />} title="Para cuidar agora" />
              <Button asChild variant="ghost" size="sm"><Link href="/respostas">Ver respostas <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
            </div>
            {insights.alerts.length ? (
              <div className="mt-4 space-y-3">
                {insights.alerts.slice(0, 3).map((alert) => (
                  <article key={alert.responseId} className="rounded-xl border border-danger/15 bg-danger-soft/60 px-4 py-3">
                    <p className="text-sm font-bold text-text-primary">{alert.rating}/5{alert.cause ? ` · ${alert.cause}` : ""} <span className="font-normal text-muted-foreground">· {formatDateTime(alert.createdAt)}</span></p>
                    {alert.comment ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-text-secondary">“{alert.comment}”</p> : null}
                  </article>
                ))}
              </div>
            ) : <EmptyText>Nenhuma nota baixa no período. Continue ouvindo para confirmar.</EmptyText>}
            {insights.recentComments.length ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><MessageSquareText className="h-4 w-4" /> Comentários recentes</p>
                <div className="mt-3 space-y-2">
                  {insights.recentComments.map((comment) => (
                    <p key={comment.responseId} className="line-clamp-2 text-sm leading-6 text-text-secondary"><strong className="text-text-primary">{comment.rating}/5</strong> · “{comment.comment}”</p>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function LoadingOverview() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" aria-live="polite">
      <Card className="lg:col-span-2"><CardContent className="min-h-56 p-6"><p className="text-sm text-muted-foreground">Carregando…</p><div className="mt-6 h-10 w-48 animate-pulse rounded-xl bg-surface-muted" /><div className="mt-4 h-4 w-72 max-w-full animate-pulse rounded bg-surface-muted" /></CardContent></Card>
      <Card><CardContent className="min-h-56 p-6"><div className="h-4 w-32 animate-pulse rounded bg-surface-muted" /><div className="mt-5 h-20 animate-pulse rounded-xl bg-surface-muted" /></CardContent></Card>
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return <h3 className="flex items-center gap-2 text-sm font-bold text-text-primary"><span className="text-brand">{icon}</span>{title}</h3>;
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl bg-surface-muted px-4 py-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 text-xl font-bold tracking-tight text-text-primary">{value}</p></div>;
}

function Bar({ value, tone }: { value: number; tone: string }) {
  return <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

function ReturnRow({ label, value, tone }: { label: string; value: number | null; tone: string }) {
  return <div><div className="flex justify-between"><span className="text-text-secondary">{label}</span><strong className="text-text-primary">{formatPercent(value)}</strong></div><Bar value={value ?? 0} tone={tone} /></div>;
}

function EmptyText({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-muted-foreground">{children}</p>;
}

function EvolutionChart({ insights }: { insights: DashboardInsights }) {
  const axisLabels = evolutionAxisLabels(insights.evolution);
  const max = Math.max(1, ...insights.evolution.map((point) => point.responses));
  return (
    <div className="mt-4">
      <div className="flex h-28 items-end gap-1" role="img" aria-label="Evolução de respostas válidas no período">
        {insights.evolution.map((point) => (
          <div key={point.start} className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-2" title={`${point.label}: ${point.responses} respostas`}>
            <div className={`w-full rounded-t-md ${point.responses ? "bg-brand" : "bg-surface-muted"}`} style={{ height: `${Math.max(6, (point.responses / max) * 88)}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">{axisLabels[0]}</span>
        <span className="hidden shrink-0 sm:inline">respostas válidas</span>
        {axisLabels[1] ? <span className="min-w-0 truncate text-right">{axisLabels[1]}</span> : <span aria-hidden="true" />}
      </div>
    </div>
  );
}

export function KpiCard({ title, value, comparison, format }: {
  title: string;
  value: DashboardKpiValue | null;
  comparison?: DashboardKpiComparison;
  format: "count" | "rating" | "percent";
}) {
  const display = value ? getValueDisplay(value, format) : { value: "Carregando…", detail: null };
  const comparisonText = value?.status === "value" && comparison ? getComparisonDisplay(comparison, format) : null;
  return (
    <Card><CardContent className="min-h-32 p-5">
      <p className="text-sm text-muted-foreground">{title}</p>
      {display.detail ? <p className={`mt-3 text-sm leading-5 ${display.detailKind === "error" ? "text-danger" : "text-muted-foreground"}`}>{display.detail}</p>
        : <p className="mt-3 text-3xl font-semibold text-text-primary">{display.value}</p>}
      {comparisonText ? <p className="mt-2 text-xs text-muted-foreground">{comparisonText}</p> : null}
    </CardContent></Card>
  );
}

function getValueDisplay(value: DashboardKpiValue, format: "count" | "rating" | "percent"): { value: string; detail: string | null; detailKind?: "error" | "empty" } {
  if (value.status === "error") return { value: "", detail: "Não foi possível carregar este indicador.", detailKind: "error" };
  if (value.status === "no_data") {
    if (value.reason === "no_primary_question_configured") return { value: "", detail: "Configure uma pergunta principal de avaliação de 1 a 5." };
    if (value.reason === "no_compatible_primary_question") return { value: "", detail: "A pergunta principal está indisponível ou não é compatível." };
    return { value: "", detail: "Sem avaliações válidas neste período." };
  }
  const formatted = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: format === "count" ? 0 : 1, minimumFractionDigits: 0 }).format(value.value);
  return { value: format === "rating" ? `${formatted}/5` : format === "percent" ? `${formatted}%` : formatted, detail: null };
}

function getComparisonDisplay(comparison: DashboardKpiComparison, format: "count" | "rating" | "percent"): string {
  if (comparison.status === "error") return "Comparação indisponível.";
  if (comparison.status === "no_data") return "Sem dados no período anterior para comparar.";
  const delta = comparison.deltaAbsolute;
  const signedDelta = `${delta > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: format === "count" ? 0 : 1 }).format(delta)}`;
  const absolute = format === "count" ? `${signedDelta} respostas` : format === "rating" ? `${signedDelta} ponto${Math.abs(delta) === 1 ? "" : "s"} na escala` : `${signedDelta} p.p.`;
  const relative = comparison.deltaPercent === null ? " · sem base percentual" : ` · ${comparison.deltaPercent > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(comparison.deltaPercent)}%`;
  return `${absolute} vs. período anterior${relative}`;
}

function periodUrl(state: DashboardPeriodUrlState): string {
  const params = new URLSearchParams(window.location.search);
  params.set("preset", state.preset);
  if (state.preset === "custom") {
    params.set("start", state.customStart);
    params.set("end", state.customEnd);
  } else {
    params.delete("start");
    params.delete("end");
  }
  return `${window.location.pathname}?${params.toString()}`;
}

function periodQueryFromSearch(search: string): string {
  const params = new URLSearchParams(search);
  const period = new URLSearchParams();
  for (const key of ["preset", "start", "end"]) {
    const value = params.get(key);
    if (value) period.set(key, value);
  }
  return period.toString();
}

function formatPeriod(start: string, end: string): string {
  const formatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Fortaleza" });
  const lastInstant = new Date(Date.parse(end) - 1);
  return `${formatter.format(new Date(start))} a ${formatter.format(lastInstant)}`;
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" }).format(new Date(value));
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);
}

function formatNumber(value: number | null): string {
  return value === null ? "—" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}

function formatPercent(value: number | null): string {
  return value === null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value)}%`;
}

function formatBalance(value: number | null): string {
  if (value === null) return "—";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

function healthClasses(health: DashboardInsights["health"]): string {
  if (health === "Excelente" || health === "Boa") return "bg-success-soft text-success";
  if (health === "Regular") return "bg-warning-soft text-warning";
  if (health === "Atenção necessária") return "bg-danger-soft text-danger";
  return "bg-surface-muted text-muted-foreground";
}
