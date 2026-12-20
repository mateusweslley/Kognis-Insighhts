"use client";

import { ChevronDown, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { DashboardCanvas } from "@/components/dashboard/dashboard-canvas";
import { DashboardOverview } from "@/components/dashboard/dashboard-overview";
import { ActionToast } from "@/components/ui/action-toast";
import { Button } from "@/components/ui/button";
import { FeedbackBanner } from "@/components/ui/feedback-banner";
import { FocusedPanel } from "@/components/ui/focused-panel";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getDashboards } from "@/lib/dashboards";
import { createDashboardFromTemplate, internalDashboardTemplates } from "@/lib/dashboard-templates";
import { dashboardSelectLabels } from "@/lib/dashboard-widget-presentation";
import type { Dashboard } from "@/types/dashboard";
import type { Survey } from "@/types/survey";

type DashboardWorkspaceProps = {
  companyId: string;
  surveys: Survey[];
  totalCampaigns: number;
  error?: string | null;
  initialPeriodQuery?: string;
};

// A opção "Visão geral" não é um dashboard persistido: é o dashboard padrão do
// sistema, apresentado quando o usuário ainda não selecionou um painel próprio.
const OVERVIEW_ID = "__overview__";

export function DashboardWorkspace({
  companyId,
  surveys,
  totalCampaigns,
  error: overviewError,
  initialPeriodQuery,
}: DashboardWorkspaceProps) {
  const router = useRouter();
  const [dashboards, setDashboards] = useState<Dashboard[] | null>(null);
  const [selectedId, setSelectedId] = useState<string>(OVERVIEW_ID);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState<string>("custom");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [highlightedDashboardId, setHighlightedDashboardId] = useState<string | null>(null);
  const dismissMessage = useCallback(() => setMessage(null), []);

  async function loadDashboards() {
    try {
      const result = await getDashboards(companyId);
      setDashboards(result.dashboards);
      if (result.error) setError(result.error);
    } catch {
      // Sem isto, uma falha de rede deixava dashboards=null para sempre e o
      // botão "Novo dashboard" parecia morto: o painel nem era montado.
      setDashboards([]);
      setError("Não foi possível carregar os dashboards agora. Você ainda pode criar um novo.");
    }
  }

  function openCreatePanel() {
    setError(null);
    setIsCreating(true);
  }

  useEffect(() => {
    loadDashboards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId]);

  async function handleCreate() {
    setIsLoading(true);
    setError(null);

    const result = await createDashboardFromTemplate(
      templateId,
      companyId,
      name.trim() || "Meu dashboard",
    );

    if (result.error || !result.dashboardId) {
      setError(result.error ?? "Não foi possível criar o dashboard.");
      setIsLoading(false);
      return;
    }

    setName("");
    setTemplateId("custom");
    setIsCreating(false);
    setIsLoading(false);

    await loadDashboards();
    setSelectedId(result.dashboardId);
    setHighlightedDashboardId(result.dashboardId);
    setMessage("Dashboard criado e aberto. Adicione uma análise quando quiser.");
    router.refresh();
  }

  const selectedDashboard =
    selectedId !== OVERVIEW_ID ? dashboards?.find((d) => d.id === selectedId) ?? null : null;

  return (
    <div className="space-y-4">
      <ActionToast message={message} onDismiss={dismissMessage} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-text-primary">Dashboard</h1>
        <Button type="button" variant="ghost" size="sm" className="min-h-10" aria-haspopup="dialog" aria-expanded={isCreating} onClick={openCreatePanel}>
          <Plus className="mr-1 h-4 w-4" /> Novo dashboard
        </Button>
      </div>

      {error && !isCreating ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => { setError(null); setDashboards(null); void loadDashboards(); }}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      {dashboards === null ? (
        <p className="text-sm text-muted-foreground">Carregando dashboard…</p>
      ) : (
        <>
          <div className="relative">
            <Select
              value={selectedId}
              onChange={(event) => setSelectedId(event.target.value)}
              className={`h-9 w-full text-sm transition sm:max-w-[240px] ${highlightedDashboardId === selectedId ? "ring-2 ring-brand ring-offset-2" : ""}`}
              aria-label="Selecionar dashboard"
            >
              <option value={OVERVIEW_ID}>Visão geral</option>
              {dashboards.map((dashboard, index) => (
                <option key={dashboard.id} value={dashboard.id}>
                  {dashboardSelectLabels(dashboards)[index]}
                </option>
              ))}
            </Select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          </div>

          {selectedDashboard ? (
            <DashboardCanvas dashboardId={selectedDashboard.id} companyId={companyId} />
          ) : (
            <DashboardOverview surveys={surveys} totalCampaigns={totalCampaigns} error={overviewError} initialPeriodQuery={initialPeriodQuery} />
          )}
        </>
      )}
      <FocusedPanel
        open={isCreating}
        title="Novo dashboard"
        description="Crie um painel focado sem perder a visão atual. Ao concluir, ele abre automaticamente."
        onClose={() => { setIsCreating(false); setError(null); }}
        disableClose={isLoading}
        size="lg"
      >
        <CreateDashboardForm
          name={name}
          setName={setName}
          templateId={templateId}
          setTemplateId={setTemplateId}
          isLoading={isLoading}
          error={error}
          onCancel={() => {
            setIsCreating(false);
            setError(null);
          }}
          onCreate={handleCreate}
        />
      </FocusedPanel>
    </div>
  );
}

function CreateDashboardForm({
  name,
  setName,
  templateId,
  setTemplateId,
  isLoading,
  error,
  onCancel,
  onCreate,
}: {
  name: string;
  setName: (value: string) => void;
  templateId: string;
  setTemplateId: (value: string) => void;
  isLoading: boolean;
  error: string | null;
  onCancel: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="dashboard-name">Nome</Label>
          <Input
            id="dashboard-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex: Satisfação do cliente"
          />
        </div>
        <div className="space-y-2">
          <Label>Começar com um modelo</Label>
          <div className="grid gap-2 md:grid-cols-2">
            {internalDashboardTemplates.map((template) => {
              const isSelected = templateId === template.id;

              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => setTemplateId(template.id)}
                  className={`rounded-md border p-3 text-left transition-colors ${
                    isSelected
                      ? "border-brand bg-brand-soft text-text-primary"
                      : "border-border bg-surface-muted text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <span className="block text-sm font-semibold text-text-primary">
                    {template.name}
                  </span>
                  <span className="mt-1 block text-sm leading-5">{template.description}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error ? <FeedbackBanner tone="danger">{error}</FeedbackBanner> : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={onCreate} disabled={isLoading}>
            {isLoading ? "Criando…" : "Criar dashboard"}
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={isLoading}>
            Cancelar
          </Button>
        </div>
    </div>
  );
}
