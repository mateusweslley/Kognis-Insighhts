"use client";

import { ArrowDown, ArrowUp, Check, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { ActionToast } from "@/components/ui/action-toast";
import { Button } from "@/components/ui/button";
import { FeedbackBanner } from "@/components/ui/feedback-banner";
import { FocusedPanel } from "@/components/ui/focused-panel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { getDashboard } from "@/lib/dashboards";
import {
  createDashboardWidget,
  deleteDashboardWidget,
  getDashboardWidgets,
  reorderDashboardWidgets,
  updateDashboardWidget,
} from "@/lib/dashboard-widgets";
import {
  dashboardVisualizationLabels,
  getAvailableMetricsForQuestion,
  getAvailableMetricsForSurvey,
  getAvailableVisualizationsForMetric,
  getMetricOptionsForQuestion,
  getMetricOptionsForSurvey,
} from "@/lib/dashboard-metric-compat";
import { loadMetricData, type LoadedMetricData } from "@/lib/dashboard-metric-loader";
import { resolveMetric } from "@/lib/dashboard-metric-resolver";
import {
  displayWidgetTitle,
  isGenericWidgetTitle,
  recommendedWidgetSize,
  widgetGridClasses,
  widgetSizeById,
  widgetSizeFromDimensions,
  widgetSizeWarning,
  widgetSizes,
  type WidgetSizeId,
} from "@/lib/dashboard-widget-presentation";
import { WidgetRenderer } from "@/components/dashboard/widget-renderer";
import {
  loadWidgetMetricState,
  WidgetMetricStateView,
  type WidgetMetricState,
} from "@/components/dashboard/widget-metric-state";
import type {
  Dashboard,
  DashboardMetric,
  DashboardVisualization,
  DashboardWidget,
} from "@/types/dashboard";
import type { Survey } from "@/types/survey";
import type { SurveyQuestion } from "@/types/survey-question";
import { surveyQuestionTypeLabels } from "@/types/survey-question";

type DashboardCanvasProps = {
  dashboardId: string;
  companyId: string;
};

export function DashboardCanvas({ dashboardId, companyId }: DashboardCanvasProps) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [widgets, setWidgets] = useState<DashboardWidget[]>([]);
  const [surveys, setSurveys] = useState<Survey[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [editingWidget, setEditingWidget] = useState<DashboardWidget | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [highlightedWidgetId, setHighlightedWidgetId] = useState<string | null>(null);
  const [isEditingDashboard, setIsEditingDashboard] = useState(false);
  const dismissMessage = useCallback(() => setMessage(null), []);

  useEffect(() => {
    let active = true;

    (async () => {
      const supabase = createClient();
      const [dashboardResult, widgetsResult, surveysResult] = await Promise.all([
        getDashboard(dashboardId, companyId),
        getDashboardWidgets(dashboardId),
        supabase
          .from("surveys")
          .select("*")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      ]);

      if (!active) return;

      setDashboard(dashboardResult.dashboard);
      setWidgets(widgetsResult.widgets);
      setSurveys((surveysResult.data ?? []) as Survey[]);
      setError(dashboardResult.error ?? widgetsResult.error ?? null);
      setIsLoading(false);
    })();

    return () => {
      active = false;
    };
  }, [dashboardId, companyId]);

  async function refreshWidgets() {
    const result = await getDashboardWidgets(dashboardId);
    setWidgets(result.widgets);
    if (result.error) setError(result.error);
  }

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando dashboard…</p>;
  }

  if (error && !dashboard) {
    return (
      <div className="space-y-3">
        <p className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
          Não foi possível carregar este dashboard.
        </p>
        <Button variant="secondary" onClick={() => window.location.reload()}>
          Tentar novamente
        </Button>
      </div>
    );
  }

  if (!dashboard) {
    return <p className="text-sm text-muted-foreground">Dashboard não encontrado.</p>;
  }

  const formIsOpen = isAdding || editingWidget !== null;

  return (
    <div className="space-y-5">
      <ActionToast message={message} onDismiss={dismissMessage} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">{dashboard.name}</h2>
          {dashboard.description ? (
            <p className="mt-1 text-sm text-muted-foreground">{dashboard.description}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={isEditingDashboard ? "default" : "secondary"}
            size="sm"
            aria-pressed={isEditingDashboard}
            onClick={() => setIsEditingDashboard((value) => !value)}
          >
            {isEditingDashboard ? <Check className="mr-2 h-4 w-4" /> : <SlidersHorizontal className="mr-2 h-4 w-4" />}
            {isEditingDashboard ? "Concluir edição" : "Editar dashboard"}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => setIsAdding(true)} disabled={formIsOpen}>
            <Plus className="mr-2 h-4 w-4" />
            Adicionar widget
          </Button>
        </div>
      </div>


      <FocusedPanel
        open={isAdding || editingWidget !== null}
        title={editingWidget ? "Editar análise" : "Adicionar widget"}
        description="Configure uma análise por vez, com prévia da escolha. Ao salvar, o widget aparece destacado no dashboard."
        onClose={() => { setIsAdding(false); setEditingWidget(null); }}
        size="lg"
      >
        {isAdding || editingWidget ? (
          <WidgetForm
            dashboardId={dashboard.id}
            surveys={surveys}
            widget={editingWidget}
            onCancel={() => { setIsAdding(false); setEditingWidget(null); }}
            onSaved={async (widgetId) => {
              const wasEditing = Boolean(editingWidget);
              setIsAdding(false);
              setEditingWidget(null);
              await refreshWidgets();
              setHighlightedWidgetId(widgetId);
              setMessage(wasEditing ? "Análise atualizada." : "Widget adicionado ao dashboard.");
            }}
          />
        ) : null}
      </FocusedPanel>

      {widgets.length === 0 && !formIsOpen ? (
        <div className="grid gap-4 rounded-lg border border-dashed border-border p-10 text-center">
          <div className="mx-auto">
            <p className="text-sm font-medium text-text-primary">
              Este dashboard ainda não possui widgets.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Adicione uma análise para começar a acompanhar seus dados.
            </p>
            <Button className="mt-4" onClick={() => setIsAdding(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Adicionar widget
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {widgets.map((widget, index) => (
            <WidgetCard
              key={widget.id}
              widget={widget}
              displayTitle={widgetDisplayTitles(widgets)[index]}
              widgets={widgets}
              index={index}
              highlighted={highlightedWidgetId === widget.id}
              editing={isEditingDashboard}
              surveyTitle={surveys.find((survey) => survey.id === widget.survey_id)?.title}
              onChanged={async (feedback) => {
                await refreshWidgets();
                if (feedback) setMessage(feedback);
              }}
              onEdit={() => setEditingWidget(widget)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function widgetDisplayTitles(widgets: DashboardWidget[]): string[] {
  const titles = widgets.map((widget) => displayWidgetTitle(widget.title, widget.metric));
  const counts = new Map<string, number>();
  for (const title of titles) counts.set(title, (counts.get(title) ?? 0) + 1);
  const seen = new Map<string, number>();
  return titles.map((title) => {
    if ((counts.get(title) ?? 0) < 2) return title;
    const occurrence = (seen.get(title) ?? 0) + 1;
    seen.set(title, occurrence);
    return `${title} (${occurrence})`;
  });
}

function WidgetCard({
  widget,
  displayTitle,
  widgets,
  index,
  highlighted,
  editing,
  surveyTitle,
  onChanged,
  onEdit,
}: {
  widget: DashboardWidget;
  displayTitle: string;
  widgets: DashboardWidget[];
  index: number;
  highlighted?: boolean;
  editing?: boolean;
  surveyTitle?: string;
  onChanged: (feedback?: string) => Promise<void>;
  onEdit: () => void;
}) {
  const [metricState, setMetricState] = useState<WidgetMetricState>({ status: "loading" });
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    setMetricState({ status: "loading" });

    void loadWidgetMetricState(widget).then((state) => {
      if (active) setMetricState(state);
    });

    return () => {
      active = false;
    };
  }, [widget, retryAttempt]);

  function retryMetricLoad() {
    setMetricState({ status: "loading" });
    setRetryAttempt((attempt) => attempt + 1);
  }

  async function move(direction: "up" | "down") {
    const otherIndex = direction === "up" ? index - 1 : index + 1;

    if (otherIndex < 0 || otherIndex >= widgets.length) return;

    const next = [...widgets];
    [next[index], next[otherIndex]] = [next[otherIndex], next[index]];
    await reorderDashboardWidgets(next.map((item, i) => ({ id: item.id, position: i + 1 })));
    await onChanged("Ordem das análises atualizada.");
  }

  async function remove() {
    setIsDeleting(true);
    await deleteDashboardWidget(widget.id);
    setIsDeleting(false);
    setIsConfirmingDelete(false);
    await onChanged("Análise excluída.");
  }

  const size = widgetSizeFromDimensions(widget.width, widget.height);
  const sizeWarning = widgetSizeWarning(widget.metric, widget.visualization, size);

  return (
    <Card
      className={`${widgetGridClasses(size)} flex flex-col shadow-subtle transition ${
        highlighted ? "ring-2 ring-brand ring-offset-2" : ""
      } ${editing ? "border-brand/30" : ""}`}
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
        <div className="min-w-0">
          <CardTitle className="line-clamp-2 break-words text-base" title={displayTitle}>{displayTitle}</CardTitle>
          <CardDescription className="mt-0.5 line-clamp-2 break-words text-xs" title={surveyTitle ?? undefined}>
            {surveyTitle ?? "Pesquisa não selecionada"}
            {editing ? ` · tamanho ${size.label}` : ""}
          </CardDescription>
        </div>
        {editing ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => move("up")}
              disabled={index === 0}
              aria-label="Mover para cima"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => move("down")}
              disabled={index === widgets.length - 1}
              aria-label="Mover para baixo"
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onEdit} aria-label="Editar análise">
              <Pencil className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setIsConfirmingDelete(true)}
              aria-label="Excluir análise"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col pt-1">
        <WidgetMetricStateView
          state={metricState}
          visualization={widget.visualization}
          metricType={widget.metric}
          onRetry={retryMetricLoad}
        />
        {editing && sizeWarning ? (
          <p className="mt-4 rounded-xl border border-warning/25 bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
            {sizeWarning} Edite a análise para ajustar o tamanho.
          </p>
        ) : null}
      </CardContent>

      {isConfirmingDelete ? (
        <div className="border-t border-border p-4">
          <p className="text-sm text-text-primary">Excluir esta análise?</p>
          <div className="mt-3 flex gap-2">
            <Button type="button" size="sm" variant="destructive" onClick={remove} disabled={isDeleting}>
              {isDeleting ? "Excluindo…" : "Excluir"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setIsConfirmingDelete(false)}
              disabled={isDeleting}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
function WidgetForm({
  dashboardId,
  surveys,
  widget,
  onCancel,
  onSaved,
}: {
  dashboardId: string;
  surveys: Survey[];
  widget?: DashboardWidget | null;
  onCancel: () => void;
  onSaved: (widgetId: string) => Promise<void>;
}) {
  const isEditing = Boolean(widget);
  const [surveyId, setSurveyId] = useState<string>(widget?.survey_id ?? "");
  const [questions, setQuestions] = useState<SurveyQuestion[]>([]);
  const [questionsLoaded, setQuestionsLoaded] = useState(false);
  const [questionId, setQuestionId] = useState<string>(widget?.question_id ?? "");
  const [metric, setMetric] = useState<DashboardMetric>(widget?.metric ?? "response_count");
  const [visualization, setVisualization] = useState<DashboardVisualization>(
    widget?.visualization ?? "kpi",
  );
  const [title, setTitle] = useState(widget && !isGenericWidgetTitle(widget.title) ? widget.title : "");
  const [sizeId, setSizeId] = useState<WidgetSizeId>(
    widget
      ? widgetSizeFromDimensions(widget.width, widget.height).id
      : recommendedWidgetSize("response_count", "kpi").id,
  );
  const [sizeTouched, setSizeTouched] = useState(Boolean(widget));
  const [previewData, setPreviewData] = useState<LoadedMetricData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [metricSearch, setMetricSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedQuestion = useMemo(
    () => questions.find((q) => q.id === questionId) ?? null,
    [questions, questionId],
  );

  const availableMetrics = useMemo(() => selectedQuestion ? getAvailableMetricsForQuestion(selectedQuestion) : getAvailableMetricsForSurvey(), [selectedQuestion]);
  const metricOptions = useMemo(() => {
    const options = selectedQuestion ? getMetricOptionsForQuestion(selectedQuestion) : getMetricOptionsForSurvey();
    const term = metricSearch.trim().toLowerCase();
    return term ? options.filter((o) => `${o.label} ${o.description}`.toLowerCase().includes(term)) : options;
  }, [selectedQuestion, metricSearch]);

  useEffect(() => {
    let active = true;

    if (!surveyId) {
      setQuestions([]);
      setQuestionsLoaded(true);
      return;
    }

    setQuestionsLoaded(false);

    (async () => {
      const supabase = createClient();
      const result = await supabase
        .from("survey_questions")
        .select("id,survey_id,type,title,description,required,position,options,created_at,updated_at,topic")
        .eq("survey_id", surveyId)
        .order("position", { ascending: true });

      if (!active) return;
      setQuestions((result.data ?? []) as SurveyQuestion[]);
      setQuestionsLoaded(true);
    })();

    return () => {
      active = false;
    };
  }, [surveyId]);

  useEffect(() => {
    // Enquanto as perguntas ainda carregam, não reajusta a métrica para evitar
    // sobrescrever a seleção original (ex.: edição de um widget com pergunta).
    if (!questionsLoaded) return;

    // Ao trocar de pergunta, reajusta a métrica para a primeira disponível.
    if (!availableMetrics.includes(metric)) {
      setMetric(availableMetrics[0] ?? "response_count");
    }
  }, [questionsLoaded, availableMetrics, metric]);

  useEffect(() => {
    if (!questionsLoaded) return;

    const visuals = getAvailableVisualizationsForMetric(metric);
    if (!visuals.includes(visualization)) {
      setVisualization(visuals[0] ?? "kpi");
    }
  }, [questionsLoaded, metric, visualization]);

  // Tamanho recomendado acompanha a análise até o usuário escolher outro.
  useEffect(() => {
    if (!sizeTouched) setSizeId(recommendedWidgetSize(metric, visualization).id);
  }, [metric, visualization, sizeTouched]);

  // Prévia com os dados reais da pesquisa selecionada, renderizada pelo
  // mesmo componente do dashboard — o que você vê é o que será salvo.
  useEffect(() => {
    let active = true;
    if (!surveyId) {
      setPreviewData(null);
      setPreviewLoading(false);
      return;
    }
    setPreviewLoading(true);
    void loadMetricData(surveyId).then(
      (loaded) => {
        if (!active) return;
        setPreviewData(loaded);
        setPreviewLoading(false);
      },
      () => {
        if (!active) return;
        setPreviewData(null);
        setPreviewLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [surveyId]);

  async function handleSave() {
    setIsSaving(true);
    setError(null);

    const size = widgetSizeById(sizeId);
    const payload = {
      title: title.trim() || selectedMetricOption?.label || "Nova análise",
      survey_id: surveyId || null,
      question_id: questionId || null,
      metric,
      visualization,
      width: size.width,
      height: size.height,
    };

    const result = widget
      ? await updateDashboardWidget(widget.id, payload)
      : await createDashboardWidget({ dashboard_id: dashboardId, ...payload });

    if (result.error || !result.widget) {
      setError(result.error ?? "Não foi possível salvar a análise.");
      setIsSaving(false);
      return;
    }

    setIsSaving(false);
    await onSaved(result.widget.id);
  }

  const selectedMetricOption = metricOptions.find((option) => option.metric === metric);
  const previewTitle = title.trim() || selectedMetricOption?.label || "Nova análise";

  return (
    <div className="space-y-4">
        <div aria-label="Prévia da análise">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-wide text-brand">Prévia · igual ao dashboard</p>
            <span className="text-xs font-medium text-muted-foreground">
              Tamanho {widgetSizeById(sizeId).label}
              {!sizeTouched ? " (recomendado)" : ""}
            </span>
          </div>
          <Card className={`${widgetGridClasses(widgetSizeById(sizeId))} flex flex-col shadow-subtle`}>
            <CardHeader className="pb-2">
              <CardTitle className="line-clamp-2 break-words text-base" title={previewTitle}>{previewTitle}</CardTitle>
              <CardDescription className="mt-0.5 line-clamp-2 break-words text-xs">
                {surveys.find((survey) => survey.id === surveyId)?.title ?? "Selecione uma pesquisa"}
                {selectedQuestion ? ` · ${selectedQuestion.title}` : " · nível da pesquisa"}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col pt-1">
              {!surveyId ? (
                <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm leading-6 text-muted-foreground">
                  Selecione uma pesquisa para ver a prévia com os dados reais.{" "}
                  {selectedMetricOption?.description ?? ""}
                </p>
              ) : previewLoading && !previewData ? (
                <div role="status" aria-live="polite" aria-label="Carregando prévia">
                  <div className="h-6 w-28 animate-pulse rounded-full bg-surface-muted" />
                  <div className="mt-4 h-12 w-36 animate-pulse rounded-xl bg-surface-muted" />
                  <div className="mt-3 h-4 w-52 max-w-full animate-pulse rounded bg-surface-muted" />
                </div>
              ) : previewData?.error ? (
                <p role="alert" className="rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger">
                  Não foi possível carregar os dados para a prévia. Você ainda pode salvar e conferir no dashboard.
                </p>
              ) : previewData ? (
                <WidgetRenderer
                  metric={resolveMetric(
                    {
                      id: widget?.id ?? "preview",
                      dashboard_id: dashboardId,
                      title: previewTitle,
                      survey_id: surveyId,
                      question_id: questionId || null,
                      metric,
                      visualization,
                      config: {},
                      position: widget?.position ?? 1,
                      width: widgetSizeById(sizeId).width,
                      height: widgetSizeById(sizeId).height,
                      created_at: "",
                      updated_at: "",
                    },
                    previewData.data,
                    previewData.questions,
                  )}
                  visualization={visualization}
                  metricType={metric}
                />
              ) : null}
            </CardContent>
          </Card>
          {widgetSizeWarning(metric, visualization, widgetSizeById(sizeId)) ? (
            <p role="alert" className="mt-3 rounded-xl border border-warning/25 bg-warning-soft px-4 py-3 text-sm leading-6 text-warning">
              {widgetSizeWarning(metric, visualization, widgetSizeById(sizeId))}
            </p>
          ) : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="widget-survey">Pesquisa</Label>
          <Select
            id="widget-survey"
            value={surveyId}
            onChange={(event) => {
              setSurveyId(event.target.value);
              setQuestionId("");
            }}
          >
            <option value="">— Selecionar —</option>
            {surveys.map((survey) => (
              <option key={survey.id} value={survey.id}>
                {survey.title}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="widget-question">Pergunta (opcional)</Label>
          <Select
            id="widget-question"
            value={questionId}
            onChange={(event) => setQuestionId(event.target.value)}
          >
            <option value="">— Nível da pesquisa —</option>
            {questions.map((question) => (
              <option key={question.id} value={question.id}>
                {question.title} ({surveyQuestionTypeLabels[question.type]})
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3"><Label htmlFor="widget-metric-search">Modelo de análise</Label><span className="text-xs text-muted-foreground">Recomendadas primeiro</span></div>
          <Input id="widget-metric-search" value={metricSearch} onChange={(e)=>setMetricSearch(e.target.value)} placeholder="Buscar análise…" />
          {(["recommended","advanced"] as const).map((group)=>{const options=metricOptions.filter(o=>o.group===group); if(!options.length)return null; return <div key={group} className="space-y-2"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{group==="recommended"?"Recomendadas":"Avançadas"}</p><div className="grid gap-2 sm:grid-cols-2">{options.map((option)=><button key={option.metric} type="button" onClick={()=>setMetric(option.metric)} className={`rounded-xl border p-3 text-left transition ${metric===option.metric?"border-brand bg-brand-soft":"border-border bg-surface hover:border-brand/40"}`}><span className="block text-sm font-semibold text-text-primary">{option.label}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{option.description}</span></button>)}</div></div>})}
          {!metricOptions.length ? <p className="text-sm text-muted-foreground">Nenhuma análise encontrada para esta busca.</p> : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="widget-visualization">Visualização</Label>
          <Select
            id="widget-visualization"
            value={visualization}
            onChange={(event) => setVisualization(event.target.value as DashboardVisualization)}
          >
            {getAvailableVisualizationsForMetric(metric).map((v) => (
              <option key={v} value={v}>
                {dashboardVisualizationLabels[v]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <div className="flex items-end justify-between gap-3">
            <Label htmlFor="widget-size">Tamanho no dashboard</Label>
            <span className="text-xs text-muted-foreground">
              Recomendado: {recommendedWidgetSize(metric, visualization).label}
            </span>
          </div>
          <Select
            id="widget-size"
            value={sizeId}
            onChange={(event) => {
              setSizeId(event.target.value as WidgetSizeId);
              setSizeTouched(true);
            }}
          >
            {widgetSizes.map((size) => (
              <option key={size.id} value={size.id}>
                {size.label} — {size.description}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="widget-title">Título</Label>
          <Input
            id="widget-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={selectedMetricOption ? `Ex: ${selectedMetricOption.label}` : "Ex: Média de satisfação"}
          />
        </div>

        {error ? <FeedbackBanner tone="danger">{error}</FeedbackBanner> : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={handleSave} disabled={isSaving || !surveyId}>
            {isSaving ? "Salvando…" : isEditing ? "Salvar alterações" : "Adicionar ao dashboard"}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={isSaving}>
            Cancelar
          </Button>
        </div>
    </div>
  );
}
