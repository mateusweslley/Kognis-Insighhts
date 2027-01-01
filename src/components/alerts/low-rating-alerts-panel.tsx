"use client";

import { Eye, MessageCircle, TriangleAlert, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ALERT_STATUS_LABELS,
  recoveryWhatsAppUrl,
  type AlertStatus,
} from "@/lib/low-rating-alerts";
import type { LowRatingAlert } from "@/lib/low-rating-alerts.server";
import type { NormalizedResponse } from "@/lib/response-normalizer";

type FullResponse = NormalizedResponse & { surveyTitle: string };

export function LowRatingAlertsPanel({
  initialAlerts,
  companyName,
  statusPersistenceAvailable,
  error,
}: {
  initialAlerts: LowRatingAlert[];
  companyName: string;
  statusPersistenceAvailable: boolean;
  error: string | null;
}) {
  const [alerts, setAlerts] = useState(initialAlerts);
  const [selected, setSelected] = useState<LowRatingAlert | null>(null);
  const [fullResponse, setFullResponse] = useState<FullResponse | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const pending = alerts.filter((a) => a.status === "novo" || a.status === "em_contato");

  async function openResponse(alert: LowRatingAlert) {
    setSelected(alert);
    setFullResponse(null);
    setDetailError(null);
    const response = await fetch(`/api/respostas/feedbacks/${encodeURIComponent(alert.responseId)}`, { cache: "no-store" });
    const payload = (await response.json()) as FullResponse | { error: string };
    if (!response.ok || "error" in payload) {
      setDetailError("error" in payload ? payload.error : "Não foi possível carregar a resposta.");
      return;
    }
    setFullResponse(payload);
  }

  async function changeStatus(alert: LowRatingAlert, status: AlertStatus) {
    setStatusError(null);
    const response = await fetch("/api/alertas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responseId: alert.responseId, status }),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      setStatusError(payload?.error ?? "Não foi possível salvar o status.");
      return;
    }
    setAlerts((current) => current.map((a) => (a.responseId === alert.responseId ? { ...a, status } : a)));
  }

  return (
    <div className="space-y-7">
      <PageHeader
        title="Alertas de nota baixa"
        description={`${pending.length} pendente(s) de recuperação. Clique em um alerta para abrir a resposta completa.`}
        eyebrow="Recuperação"
      />
      {error ? <p className="rounded-md bg-danger-soft p-4 text-sm text-danger" role="alert">{error}</p> : null}
      {!statusPersistenceAvailable ? (
        <p className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-text-secondary">
          Você já pode acompanhar os alertas aqui e chamar o cliente no WhatsApp. O registro do status de recuperação entra em breve.
        </p>
      ) : null}
      {statusError ? <p className="rounded-md bg-danger-soft p-4 text-sm text-danger" role="alert">{statusError}</p> : null}
      {!alerts.length && !error ? (
        <p className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-text-secondary">
          Nenhuma nota baixa (1–2) registrada. Quando um cliente avaliar mal, o alerta aparece aqui.
        </p>
      ) : null}
      <div className="space-y-3">
        {alerts.map((alert) => (
          <Card key={alert.responseId}>
            <CardContent className="space-y-3 p-4 sm:p-5">
              <button type="button" className="block w-full text-left" onClick={() => void openResponse(alert)}>
                <span className="flex flex-wrap items-center gap-2">
                  <TriangleAlert className="h-4 w-4 text-danger" />
                  <strong className="text-text-primary">Nota {alert.rating}</strong>
                  <span className="text-sm text-muted-foreground">
                    {alert.respondentName ?? "Cliente não identificado"} · {alert.surveyTitle} · {formatDate(alert.createdAt)}
                    {alert.occurrences > 1 ? ` · ${alert.occurrences} avaliações em 24h` : ""}
                  </span>
                  <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                    {ALERT_STATUS_LABELS[alert.status]}
                  </span>
                </span>
                {alert.reason ? <span className="mt-2 block text-sm text-text-secondary">Motivo: {alert.reason}</span> : null}
                {alert.comment ? <span className="mt-1 block text-sm text-text-primary">“{alert.comment}”</span> : null}
                <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand">
                  <Eye className="h-4 w-4" /> Abrir resposta completa
                </span>
              </button>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <label className="text-sm text-muted-foreground" htmlFor={`status-${alert.responseId}`}>Status</label>
                <select
                  id={`status-${alert.responseId}`}
                  className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-text-primary disabled:opacity-60"
                  value={alert.status}
                  disabled={!statusPersistenceAvailable}
                  title={statusPersistenceAvailable ? undefined : "Registro de status em breve"}
                  onChange={(event) => void changeStatus(alert, event.target.value as AlertStatus)}
                >
                  {Object.entries(ALERT_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
                {alert.whatsapp ? (
                  <Button variant="secondary" asChild>
                    <a href={recoveryWhatsAppUrl(alert.whatsapp, alert.respondentName, companyName)} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-4 w-4" /> Chamar no WhatsApp
                    </a>
                  </Button>
                ) : null}
                {alert.profileId ? (
                  <Button variant="secondary" asChild>
                    <Link href={`/clientes?perfil=${encodeURIComponent(alert.profileId)}`}>
                      <UserRound className="h-4 w-4" /> Ver cliente
                    </Link>
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {selected ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 px-4 py-6 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section className="w-full max-w-2xl rounded-lg border border-border bg-surface p-5 shadow-floating" role="dialog" aria-modal="true" aria-labelledby="alert-response-title">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="alert-response-title" className="text-xl font-semibold text-text-primary">Resposta completa</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {selected.respondentName ?? "Cliente não identificado"} · {selected.surveyTitle} · {formatDate(selected.createdAt)}
                </p>
              </div>
              <Button variant="secondary" aria-label="Fechar detalhes" onClick={() => setSelected(null)}><X className="h-4 w-4" /> Fechar</Button>
            </div>
            {detailError ? <p className="mt-4 rounded-md bg-danger-soft p-3 text-sm text-danger" role="alert">{detailError}</p> : null}
            {!fullResponse && !detailError ? <p className="py-8 text-sm text-muted-foreground" role="status">Carregando resposta…</p> : null}
            {fullResponse ? (
              <div className="mt-4 max-h-[55vh] space-y-3 overflow-y-auto pr-1">
                {fullResponse.fields.map((field, index) => (
                  <div key={`${field.questionId ?? field.label}-${index}`} className="rounded-md border border-border bg-surface-muted p-4">
                    <p className="text-sm font-medium text-muted-foreground">{field.label}</p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-base text-text-primary">
                      {field.value === null || field.value === "" ? "Não respondido" : String(field.value)}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
              {selected.whatsapp ? (
                <Button variant="secondary" asChild>
                  <a href={recoveryWhatsAppUrl(selected.whatsapp, selected.respondentName, companyName)} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-4 w-4" /> Chamar no WhatsApp
                  </a>
                </Button>
              ) : null}
              {selected.profileId ? (
                <Button variant="secondary" asChild>
                  <Link href={`/clientes?perfil=${encodeURIComponent(selected.profileId)}`}>
                    <UserRound className="h-4 w-4" /> Ver cliente vinculado
                  </Link>
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">Sem cliente consentido vinculado a esta resposta.</p>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
