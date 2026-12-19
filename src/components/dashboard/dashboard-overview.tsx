import Link from "next/link";

import { EmptyState } from "@/components/dashboard/empty-state";
import { DashboardKpiPanel } from "@/components/dashboard/dashboard-kpi-panel";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Survey } from "@/types/survey";
import { surveyStatusLabels } from "@/types/survey";

type DashboardOverviewProps = {
  surveys: Survey[];
  totalCampaigns?: number;
  error?: string | null;
};

export function DashboardOverview({
  surveys,
  totalCampaigns: _totalCampaigns = 0,
  error,
}: DashboardOverviewProps) {
  const totalSurveys = surveys.length;
  const latestSurveys = surveys.slice(0, 3);

  if (totalSurveys === 0) {
    return (
      <div className="space-y-7">
        <PageHeader
          title="Visão geral"
          description="Saúde, causa, retorno e alertas da experiência do cliente."
        />
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <DashboardKpiPanel />
        <EmptyState
          title="Dashboard aguardando respostas."
          description="Quando consumidores responderem suas pesquisas, os indicadores principais aparecerão aqui."
          actionLabel="Criar primeira pesquisa"
          actionHref="/pesquisas"
        />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <PageHeader
        title="Visão geral"
        description="Saúde, causa, retorno e alertas para decidir o próximo passo da casa."
        actions={
          <Button asChild className="w-full sm:w-auto">
            <Link href="/pesquisas">Ver pesquisas</Link>
          </Button>
        }
      />

      {error ? <ErrorMessage>{error}</ErrorMessage> : null}

      <DashboardKpiPanel />

      <Card>
        <CardHeader>
          <CardTitle>Últimas pesquisas</CardTitle>
          <CardDescription>
            Resumo das pesquisas mais recentes da sua empresa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {latestSurveys.map((survey) => (
            <div
              key={survey.id}
              className="flex flex-col gap-2 rounded-md border border-border bg-surface-muted px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-text-primary">{survey.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Criada em {formatDate(survey.created_at)}
                </p>
              </div>
              <span className="w-fit rounded-md border border-border bg-surface px-2 py-1 text-xs font-medium text-text-secondary">
                {surveyStatusLabels[survey.status]}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function ErrorMessage({ children }: { children: string }) {
  return (
    <p className="rounded-md border border-danger/20 bg-danger-soft px-3 py-2 text-sm text-danger">
      {children}
    </p>
  );
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}
