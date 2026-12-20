"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  FilterX,
  MessageSquareText,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { localDateKey, type DashboardPeriodPreset, type DashboardPeriodRange } from "@/lib/dashboard-period";
import {
  buildDashboardPeriodQuery,
  buildDeepAnalysisQuery,
  countActiveDeepAnalysisFilters,
  customPeriodError,
  deepAnalysisSummaryText,
  evolutionAxisLabels,
  normalizeDeepAnalysisFilters,
  parseDeepAnalysisUrlState,
  syncDeepAnalysisUrlState,
  type DeepAnalysisUrlState,
} from "@/lib/dashboard-url-state";
import type {
  DeepAnalysisCommentSort,
  DeepAnalysisFilters,
  DeepAnalysisRatingFilter,
  DeepAnalysisResult,
  DeepAnalysisReturnFilter,
} from "@/lib/metrics/deep-analysis";

type Payload = {
  period: DashboardPeriodRange;
  previousPeriod: { start: string; end: string };
  analysis: DeepAnalysisResult;
  primaryQuestionConfigurationUnavailable: boolean;
};

const periodOptions: Array<{ value: DashboardPeriodPreset; label: string }> = [
  { value: "today", label: "Hoje" },
  { value: "this_week", label: "Esta semana" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
  { value: "custom", label: "Personalizado" },
];

export function DeepAnalysisPanel({ initialQuery }: { initialQuery: string }) {
  const today = localDateKey(new Date());
  const [urlState, setUrlState] = useState<DeepAnalysisUrlState>(() => parseDeepAnalysisUrlState(initialQuery, today));
  const [customStartDraft, setCustomStartDraft] = useState(urlState.customStart);
  const [customEndDraft, setCustomEndDraft] = useState(urlState.customEnd);
  const [searchDraft, setSearchDraft] = useState(urlState.filters.search);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [payloadQuery, setPayloadQuery] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [periodError, setPeriodError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const urlStateRef = useRef(urlState);
  const searchDraftRef = useRef(searchDraft);
  const acceptedQueryRef = useRef<string | null>(null);

  const { preset, filters } = urlState;
  const query = useMemo(() => buildDeepAnalysisQuery(urlState), [urlState]);
  const periodQuery = useMemo(() => buildDashboardPeriodQuery(urlState), [urlState]);
  const exportQuery = useMemo(
    () => buildDeepAnalysisQuery({
      ...urlState,
      filters: { ...urlState.filters, search: searchDraft.trim().slice(0, 120) },
    }),
    [searchDraft, urlState],
  );
  const isStale = payload !== null && payloadQuery !== query;
  const invalidCustomPeriod = customPeriodError(urlState, today);

  const applyState = useCallback((next: DeepAnalysisUrlState) => {
    urlStateRef.current = next;
    setUrlState(next);
    setCustomStartDraft(next.customStart);
    setCustomEndDraft(next.customEnd);
    searchDraftRef.current = next.filters.search;
    setSearchDraft(next.filters.search);
    setPeriodError(customPeriodError(next, today));
  }, [today]);

  const commitState = useCallback((next: DeepAnalysisUrlState, mode: "push" | "replace" | "none" = "push") => {
    const nextQuery = buildDeepAnalysisQuery(next);
    if (nextQuery === buildDeepAnalysisQuery(urlStateRef.current)) return;
    applyState(next);
    if (mode !== "none" && typeof window !== "undefined") {
      const url = `${window.location.pathname}?${nextQuery}`;
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    }
  }, [applyState]);

  // A URL é a fonte de verdade. Além de popstate (voltar/avançar com o painel
  // montado), sincronizamos na montagem e em pageshow: ao voltar da Visão
  // geral, o painel remonta depois do popstate e o Next pode restaurar um
  // initialQuery antigo do cache de rota — sem isto, a URL dizia preset=90
  // e a tela mostrava 30 dias/causa anterior.
  useEffect(() => {
    const syncFromLocation = () => {
      const next = syncDeepAnalysisUrlState(urlStateRef.current, window.location.search, today);
      if (next !== urlStateRef.current) acceptedQueryRef.current = null;
      // Aplica mesmo se o recorte é o mesmo: drafts/erro podem ter ficado
      // de um estado antigo restaurado junto com a página.
      applyState(next);
      const canonical = buildDeepAnalysisQuery(next);
      if (window.location.search.replace(/^\?/, "") !== canonical) {
        window.history.replaceState(null, "", `${window.location.pathname}?${canonical}`);
      }
    };
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("pageshow", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("pageshow", syncFromLocation);
    };
  }, [applyState, today]);

  // A busca só vira uma entrada de histórico depois de uma pausa na digitação
  // (ou Enter), para voltar não percorrer cada tecla.
  useEffect(() => {
    const value = searchDraft.trim().slice(0, 120);
    if (value === urlStateRef.current.filters.search) return;
    const timer = window.setTimeout(() => {
      const current = urlStateRef.current;
      commitState({ ...current, filters: { ...current.filters, search: value } });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [commitState, searchDraft]);

  useEffect(() => {
    if (invalidCustomPeriod) {
      // Sem fetch e sem loading persistente: o aviso do período explica o
      // que ajustar; números anteriores, se existirem, ficam identificados.
      setState(payload ? "ready" : "error");
      return;
    }
    // Só pula a busca se o payload exibido já é deste recorte. Se o painel
    // remontou com payload/accepted de outro recorte, busca de novo.
    if (acceptedQueryRef.current === query && payloadQuery === query) return;
    let active = true;
    acceptedQueryRef.current = null;
    setState("loading");
    void fetch(`/api/dashboard/deep-analysis?${query}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => null) as Payload | { error?: string } | null;
        if (!response.ok || !data || !("analysis" in data)) {
          throw new Error(data && "error" in data && data.error ? data.error : "Falha ao carregar a análise.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        const requested = parseDeepAnalysisUrlState(query, today);
        const effective = data.analysis.status === "error"
          ? requested
          : { ...requested, filters: data.analysis.filters };
        const effectiveQuery = buildDeepAnalysisQuery(effective);
        acceptedQueryRef.current = effectiveQuery;
        setPayload(data);
        setPayloadQuery(effectiveQuery);
        setState("ready");
        // Survey/causa inválidos são removidos com replace: corrigir a URL
        // não deve criar um passo extra no voltar.
        if (effectiveQuery !== query) commitState(effective, "replace");
      })
      .catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [commitState, invalidCustomPeriod, payload, payloadQuery, query, retry, today]);

  const withPendingSearch = useCallback((next: DeepAnalysisUrlState): DeepAnalysisUrlState => ({
    ...next,
    filters: { ...next.filters, search: searchDraftRef.current.trim().slice(0, 120) },
  }), []);

  const update = useCallback((patch: Partial<DeepAnalysisFilters>) => {
    const current = urlStateRef.current;
    commitState(withPendingSearch({ ...current, filters: { ...current.filters, ...patch } }));
  }, [commitState, withPendingSearch]);

  const clearFilters = () => {
    searchDraftRef.current = "";
    setSearchDraft("");
    const current = urlStateRef.current;
    commitState({
      ...current,
      filters: { surveyId: null, rating: "all", cause: null, returnAnswer: "all", search: "", commentSort: "recent" },
    });
  };

  const changeCustomStart = (value: string) => {
    setCustomStartDraft(value);
    const candidate = { ...urlStateRef.current, preset: "custom" as const, customStart: value, customEnd: customEndDraft };
    const error = customPeriodError(candidate, today);
    if (error) {
      setPeriodError(error);
      return;
    }
    commitState(withPendingSearch(candidate));
  };

  const changeCustomEnd = (value: string) => {
    setCustomEndDraft(value);
    const candidate = { ...urlStateRef.current, preset: "custom" as const, customStart: customStartDraft, customEnd: value };
    const error = customPeriodError(candidate, today);
    if (error) {
      setPeriodError(error);
      return;
    }
    commitState(withPendingSearch(candidate));
  };

  const analysis = payload?.analysis ?? null;
  const effectiveFilters = analysis
    ? normalizeDeepAnalysisFilters(filters, analysis.availableSurveys, analysis.availableCauses)
    : filters;
  const activeFilterCount = countActiveDeepAnalysisFilters(effectiveFilters);
  const summaryText = invalidCustomPeriod
    ? payload
      ? "Intervalo inválido · mostrando o recorte anterior até você ajustar De/Até."
      : "Intervalo inválido · ajuste De/Até para carregar a análise."
    : deepAnalysisSummaryText({
        state: analysis?.status === "error" ? "error" : state,
        sampleSize: analysis && analysis.status !== "error" ? analysis.current.sampleSize : null,
        confidenceLabel: analysis && analysis.status !== "error" ? analysis.current.confidence.label : null,
        isStale,
      });

  return (
    <section className="space-y-5" aria-labelledby="deep-analysis-heading">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Button asChild variant="ghost" size="sm" className="-ml-3">
            <Link href={`/dashboard?${periodQuery}`}><ArrowLeft className="mr-1 h-4 w-4" /> Voltar à Visão geral</Link>
          </Button>
          <p className="mt-2 text-xs font-bold uppercase tracking-[0.14em] text-brand">Análise profunda</p>
          <h1 id="deep-analysis-heading" className="mt-1 text-3xl font-bold tracking-tight text-text-primary">
            Por que isso aconteceu?
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Recorte as respostas por pesquisa, nota, causa e intenção de retorno. Toda leitura mostra amostra e confiança.
            {payload ? ` ${isStale ? "Recorte anterior: " : ""}${formatPeriod(payload.period.start, payload.period.end)}.` : ""}
          </p>
        </div>
        {invalidCustomPeriod ? (
          <Button type="button" variant="secondary" disabled title="Ajuste o intervalo personalizado para exportar">
            <Download className="mr-2 h-4 w-4" /> Exportar recorte CSV
          </Button>
        ) : (
          <Button asChild variant="secondary">
            <a href={`/api/dashboard/deep-analysis?${exportQuery}&format=csv`}>
              <Download className="mr-2 h-4 w-4" /> Exportar recorte CSV
            </a>
          </Button>
        )}
      </div>

      <Card className="shadow-subtle">
        <CardContent className="p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <Field label="Período" htmlFor="deep-period">
              <Select id="deep-period" value={preset} onChange={(event) => {
                const value = event.target.value as DashboardPeriodPreset;
                commitState(withPendingSearch({
                  ...urlStateRef.current,
                  preset: value,
                  customStart: customStartDraft,
                  customEnd: customEndDraft,
                }));
              }}>
                {periodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </Select>
            </Field>
            {preset === "custom" ? (
              <>
                <Field label="De" htmlFor="deep-start">
                  <Input id="deep-start" type="date" value={customStartDraft} max={today} aria-invalid={Boolean(invalidCustomPeriod)} onChange={(event) => changeCustomStart(event.target.value)} />
                </Field>
                <Field label="Até" htmlFor="deep-end">
<Input id="deep-end" type="date" value={customEndDraft} max={today} aria-invalid={Boolean(invalidCustomPeriod)} onChange={(event) => changeCustomEnd(event.target.value)} />
                </Field>
              </>
            ) : null}
            <Field label="Pesquisa" htmlFor="deep-survey">
              <Select id="deep-survey" value={effectiveFilters.surveyId ?? ""} onChange={(event) => update({ surveyId: event.target.value || null })}>
                <option value="">Todas as pesquisas</option>
                {analysis?.availableSurveys.map((survey) => (
                  <option key={survey.id} value={survey.id}>{survey.title} ({survey.responses})</option>
                ))}
              </Select>
            </Field>
            <Field label="Nota" htmlFor="deep-rating">
              <Select id="deep-rating" value={filters.rating} onChange={(event) => update({ rating: event.target.value as DeepAnalysisRatingFilter })}>
                <option value="all">Todas as notas</option>
                <option value="positive">Positivas · 4–5</option>
                <option value="neutral">Neutra · 3</option>
                <option value="low">Baixas · 1–2</option>
                {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={String(rating)}>Somente {rating}★</option>)}
              </Select>
            </Field>
            <Field label="Causa" htmlFor="deep-cause">
              <Select id="deep-cause" value={effectiveFilters.cause ?? ""} onChange={(event) => update({ cause: event.target.value || null })}>
                <option value="">Todas as causas</option>
                {analysis?.availableCauses.map((cause) => (
                  <option key={cause.label} value={cause.label}>{cause.label} ({cause.count})</option>
                ))}
              </Select>
            </Field>
            <Field label="Voltaria?" htmlFor="deep-return">
              <Select id="deep-return" value={filters.returnAnswer} onChange={(event) => update({ returnAnswer: event.target.value as DeepAnalysisReturnFilter })}>
                <option value="all">Todas as respostas</option>
                <option value="yes">Sim</option>
                <option value="maybe">Talvez</option>
                <option value="no">Não</option>
              </Select>
            </Field>
            <Field label="Buscar nos comentários" htmlFor="deep-search">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="deep-search"
                  className="pl-9"
                  value={searchDraft}
                  placeholder="Ex.: demora"
                  onChange={(event) => {
                    searchDraftRef.current = event.target.value;
                    setSearchDraft(event.target.value);
                  }}
                  onKeyDown={(event) => { if (event.key === "Enter") update({ search: searchDraft.trim() }); }}
                />
              </div>
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {summaryText}
              {activeFilterCount ? ` · ${activeFilterCount} filtro${activeFilterCount > 1 ? "s" : ""} ativo${activeFilterCount > 1 ? "s" : ""}` : ""}
            </p>
            {activeFilterCount ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                <FilterX className="mr-1 h-4 w-4" /> Limpar filtros
              </Button>
            ) : null}
          </div>
          {invalidCustomPeriod || periodError ? (
            <p role="alert" className="mt-3 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
              {invalidCustomPeriod ?? periodError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {payload?.primaryQuestionConfigurationUnavailable ? (
        <p role="alert" className="rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm text-warning">
          A pergunta principal de avaliação não pôde ser validada. Confira a configuração da pesquisa.
        </p>
      ) : null}

      {state === "loading" && !payload ? <LoadingState /> : null}
      {state === "loading" && payload && isStale ? (
        <p className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
          Atualizando recorte… Os números abaixo ainda são do recorte anterior.
        </p>
      ) : null}
      {invalidCustomPeriod && !payload ? (
        <EmptyCard title="Ajuste o intervalo personalizado." description="A data inicial precisa ser anterior ou igual à final, dentro dos últimos 366 dias. Assim que De/Até estiver válido, a análise carrega neste recorte." />
      ) : null}
      {state === "error" && !invalidCustomPeriod ? (
        <Card className="border-danger/20 bg-danger-soft">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-danger" role="alert">
            <span>{payload ? "Não foi possível atualizar a análise profunda. Os números abaixo são do recorte anterior." : "Não foi possível carregar a análise profunda."}</span>
            <Button type="button" variant="secondary" onClick={() => { acceptedQueryRef.current = null; setRetry((value) => value + 1); }}>Tentar novamente</Button>
          </CardContent>
        </Card>
      ) : null}
      {analysis ? (
        <div aria-busy={state === "loading"} className={isStale ? "opacity-70 transition-opacity" : "transition-opacity"}>
          <AnalysisContent
            analysis={analysis}
            commentSort={filters.commentSort}
            onCommentSort={(commentSort) => update({ commentSort })}
          />
        </div>
      ) : null}
    </section>
  );
}

function AnalysisContent({
  analysis,
  commentSort,
  onCommentSort,
}: {
  analysis: DeepAnalysisResult;
  commentSort: DeepAnalysisCommentSort;
  onCommentSort: (sort: DeepAnalysisCommentSort) => void;
}) {
  if (analysis.status === "error") {
    return <EmptyCard title="Não foi possível ler este recorte." description="Tente novamente em instantes. Nenhum dado foi alterado." />;
  }
  if (analysis.status === "no_data") {
    return <EmptyCard title="Nenhuma resposta válida neste recorte." description="Amplie o período ou limpe um filtro para voltar a enxergar o sinal." />;
  }

  const { current, previous, comparison } = analysis;
  return (
    <div className="space-y-4" aria-live="polite">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="border-brand/15 shadow-card lg:col-span-2">
          <CardContent className="p-6">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Leitura do recorte</p>
            <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
              <p className="text-4xl font-bold tracking-tight text-text-primary">{current.health}</p>
              <p className="pb-1 text-sm text-muted-foreground">
                Média {formatNumber(current.averageRating)}/5 · saldo {formatBalance(current.balance)} · n={current.sampleSize} · confiança {current.confidence.label.toLowerCase()}
              </p>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-4">
              <Metric label="Positivas" value={formatPercent(current.positivePercent)} />
              <Metric label="Negativas" value={formatPercent(current.negativePercent)} />
              <Metric label="Voltariam" value={formatPercent(current.returnYesPercent)} detail={`n=${current.returnTotal}`} />
              <Metric label="Causa dominante" value={current.mainCause ?? "—"} />
            </div>
          </CardContent>
        </Card>
        <Card className="border-brand/20 bg-brand-soft/60 shadow-card">
          <CardContent className="flex h-full flex-col p-6">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-brand">
              <Sparkles className="h-4 w-4" /> Insight do recorte
            </p>
            <h2 className="mt-3 text-xl font-bold leading-snug text-text-primary">{analysis.insight.title}</h2>
            <p className="mt-3 text-sm leading-6 text-text-secondary">{analysis.insight.evidence}</p>
            <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-sm font-medium leading-6 text-text-primary">{analysis.insight.action}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-subtle">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-text-primary"><TrendingUp className="h-4 w-4 text-brand" /> Comparação com o período anterior</h2>
              <p className="mt-1 text-sm text-muted-foreground">{comparison.message}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${comparison.conclusive ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
              {comparison.conclusive ? "Comparável" : "Sem conclusão ainda"}
            </span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ComparisonMetric label="Respostas válidas" current={String(current.sampleSize)} previous={String(previous.sampleSize)} delta={formatSigned(comparison.sampleDelta, 0)} conclusive={comparison.conclusive} />
            <ComparisonMetric label="Média" current={`${formatNumber(current.averageRating)}/5`} previous={`${formatNumber(previous.averageRating)}/5`} delta={formatSigned(comparison.averageDelta, 2)} conclusive={comparison.conclusive} />
            <ComparisonMetric label="Saldo" current={formatBalance(current.balance)} previous={formatBalance(previous.balance)} delta={formatSigned(comparison.balanceDelta, 0)} conclusive={comparison.conclusive} />
            <ComparisonMetric label="Voltariam" current={formatPercent(current.returnYesPercent)} previous={formatPercent(previous.returnYesPercent)} delta={comparison.returnYesDelta === null ? "—" : `${formatSigned(comparison.returnYesDelta, 0)} p.p.`} conclusive={comparison.conclusive} />
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            Amostra atual n={current.sampleSize} ({current.confidence.label.toLowerCase()}) · anterior n={previous.sampleSize} ({previous.confidence.label.toLowerCase()}).
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-subtle">
          <CardContent className="p-5 sm:p-6">
            <h2 className="text-base font-bold text-text-primary">Evolução e distribuição</h2>
            <Evolution analysis={analysis} />
            <div className="mt-5 space-y-2">
              {analysis.distribution.map((item) => (
                <div key={item.rating} className="grid grid-cols-[2rem_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
                  <span className="font-semibold text-text-primary">{item.rating}★</span>
                  <Bar value={item.percent} tone={item.rating >= 4 ? "bg-success" : item.rating === 3 ? "bg-warning" : "bg-danger"} />
                  <span className="text-right text-muted-foreground">{formatPercent(item.percent)} · {item.count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-subtle">
          <CardContent className="p-5 sm:p-6">
            <h2 className="text-base font-bold text-text-primary">Retorno por faixa de nota</h2>
            <p className="mt-1 text-sm text-muted-foreground">Quem deu nota baixa ainda pretende voltar?</p>
            <div className="mt-5 space-y-4">
              {analysis.returnByRatingBand.map((band) => (
                <div key={band.band} className="rounded-2xl bg-surface-muted px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <strong className="text-text-primary">{band.label}</strong>
                    <span className="text-muted-foreground">{band.count} respostas · média {formatNumber(band.averageRating)}/5</span>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1"><Bar value={band.yesPercent ?? 0} tone={band.band === "positive" ? "bg-success" : band.band === "neutral" ? "bg-warning" : "bg-danger"} /></div>
                    <strong className="w-14 text-right text-text-primary">{formatPercent(band.yesPercent)}</strong>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Sim {band.yes} · Talvez {band.maybe} · Não {band.no} · n={band.returnTotal}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-subtle">
        <CardContent className="p-5 sm:p-6">
          <h2 className="text-base font-bold text-text-primary">Causa × nota × retorno</h2>
          <p className="mt-1 text-sm text-muted-foreground">Cada causa com sua distribuição de notas e intenção de voltar.</p>
          {analysis.causes.length ? (
            <div className="mt-5 space-y-3">
              {analysis.causes.map((cause) => (
                <article key={cause.label} className="rounded-2xl border border-border bg-surface px-4 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-text-primary">{cause.label}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {cause.count} menções · {formatPercent(cause.sharePercent)} das causas · média {formatNumber(cause.averageRating)}/5
                        {cause.lowRatingCount ? ` · ${cause.lowRatingCount} em notas baixas` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-bold text-text-primary">{formatPercent(cause.returnYesPercent)}</p>
                      <p className="text-xs text-muted-foreground">voltariam · n={cause.returnTotal}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-5 gap-2 text-center" aria-label={`Distribuição de notas de ${cause.label}`}>
                    {[5, 4, 3, 2, 1].map((rating) => (
                      <div key={rating} className="rounded-xl bg-surface-muted px-2 py-2">
                        <p className="text-xs font-bold text-muted-foreground">{rating}★</p>
                        <p className="mt-1 font-bold text-text-primary">{cause.distribution[rating as 1 | 2 | 3 | 4 | 5]}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">Retorno: Sim {cause.returnYes} · Talvez {cause.returnMaybe} · Não {cause.returnNo}</p>
                </article>
              ))}
            </div>
          ) : <EmptyText>Sem causa registrada neste recorte. Adicione a pergunta “O que mais pesou na sua nota?” à pesquisa.</EmptyText>}
        </CardContent>
      </Card>

      <Card className="shadow-subtle">
        <CardContent className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-text-primary"><MessageSquareText className="h-4 w-4 text-brand" /> Comentários do recorte</h2>
              <p className="mt-1 text-sm text-muted-foreground">{analysis.totalComments} comentários encontrados; mostrando até 50, sem dados de contato.</p>
            </div>
            <div className="w-44 space-y-1">
              <label htmlFor="deep-comment-sort" className="text-xs font-medium text-muted-foreground">Ordenar</label>
              <Select id="deep-comment-sort" value={commentSort} onChange={(event) => onCommentSort(event.target.value as DeepAnalysisCommentSort)}>
                <option value="recent">Mais recentes</option>
                <option value="worst">Piores notas</option>
              </Select>
            </div>
          </div>
          {analysis.comments.length ? (
            <div className="mt-5 grid gap-3 lg:grid-cols-2">
              {analysis.comments.map((comment) => (
                <article key={comment.responseId} className={`rounded-2xl border px-4 py-3 ${comment.rating <= 2 ? "border-danger/15 bg-danger-soft/50" : "border-border bg-surface"}`}>
                  <p className="text-sm font-bold text-text-primary">
                    {comment.rating}/5{comment.cause ? ` · ${comment.cause}` : ""}
                    <span className="font-normal text-muted-foreground"> · {formatDateTime(comment.createdAt)}</span>
                  </p>
                  <p className="mt-2 text-sm leading-6 text-text-secondary">“{comment.comment}”</p>
                  <p className="mt-2 truncate text-xs text-muted-foreground">{comment.surveyTitle}{comment.returnAnswer ? ` · voltaria: ${returnLabel(comment.returnAnswer)}` : ""}</p>
                </article>
              ))}
            </div>
          ) : <EmptyText>Nenhum comentário neste recorte. Tente outra busca ou amplie o período.</EmptyText>}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1"><label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">{label}</label>{children}</div>;
}
function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="min-w-0 rounded-2xl bg-surface-muted px-4 py-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 truncate text-xl font-bold text-text-primary" title={value}>{value}</p>{detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}</div>;
}
function ComparisonMetric({ label, current, previous, delta, conclusive }: { label: string; current: string; previous: string; delta: string; conclusive: boolean }) {
  return (
    <div className="rounded-2xl bg-surface-muted px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold text-text-primary">{current}</p>
      <p className="mt-1 text-xs text-muted-foreground">antes {previous}</p>
      <p className={`mt-2 text-sm font-bold ${conclusive ? "text-brand" : "text-muted-foreground"}`}>{conclusive ? delta : "sem conclusão"}</p>
    </div>
  );
}
function Bar({ value, tone }: { value: number; tone: string }) {
  return <div className="h-2 overflow-hidden rounded-full bg-surface-muted"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
function EmptyText({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-muted-foreground">{children}</p>;
}
function EmptyCard({ title, description }: { title: string; description: string }) {
  return <Card className="shadow-subtle"><CardContent className="p-6"><h2 className="text-lg font-bold text-text-primary">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p></CardContent></Card>;
}
function LoadingState() {
  return <div className="grid gap-4 lg:grid-cols-3" aria-live="polite"><Card className="lg:col-span-2"><CardContent className="min-h-52 p-6"><p className="text-sm text-muted-foreground">Carregando análise…</p><div className="mt-6 h-10 w-52 animate-pulse rounded-xl bg-surface-muted" /><div className="mt-4 h-4 w-80 max-w-full animate-pulse rounded bg-surface-muted" /></CardContent></Card><Card><CardContent className="min-h-52 p-6"><div className="h-4 w-32 animate-pulse rounded bg-surface-muted" /><div className="mt-5 h-24 animate-pulse rounded-xl bg-surface-muted" /></CardContent></Card></div>;
}
function Evolution({ analysis }: { analysis: DeepAnalysisResult }) {
  const axisLabels = evolutionAxisLabels(analysis.evolution);
  const max = Math.max(1, ...analysis.evolution.map((point) => point.responses));
  return (
    <div className="mt-4">
      <div className="flex h-28 items-end gap-1" role="img" aria-label="Evolução das respostas válidas do recorte">
        {analysis.evolution.map((point) => (
          <div key={point.start} className="flex min-w-0 flex-1 items-end" title={`${point.label}: ${point.responses} respostas${point.averageRating === null ? "" : ` · média ${formatNumber(point.averageRating)}/5`}`}>
            <div className={`w-full rounded-t-md ${point.responses ? "bg-brand" : "bg-surface-muted"}`} style={{ height: `${Math.max(6, (point.responses / max) * 104)}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="truncate">{axisLabels[0]}</span>
        <span className="hidden shrink-0 sm:inline">respostas do recorte</span>
        {axisLabels[1] ? <span className="truncate text-right">{axisLabels[1]}</span> : <span aria-hidden="true" />}
      </div>
    </div>
  );
}

function returnLabel(value: "yes" | "maybe" | "no") { return value === "yes" ? "Sim" : value === "maybe" ? "Talvez" : "Não"; }
function formatPeriod(start: string, end: string) {
  const formatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Fortaleza" });
  return `${formatter.format(new Date(start))} a ${formatter.format(new Date(Date.parse(end) - 1))}`;
}
function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" }).format(new Date(value));
}
function formatNumber(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
}
function formatPercent(value: number | null) {
  return value === null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value)}%`;
}
function formatBalance(value: number | null) {
  if (value === null) return "—";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}
function formatSigned(value: number | null, digits: number) {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)}`;
}
