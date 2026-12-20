"use client";

import { useMemo, useState } from "react";
import { MessageCircle, Search } from "lucide-react";

import {
  PILOT_LEAD_STATUSES,
  PILOT_LEAD_STATUS_LABELS,
  PILOT_OPERATION_LABELS,
  buildPilotLeadWhatsappLink,
  formatWhatsappDisplay,
  type PilotLeadStatus,
} from "@/lib/pilot-leads-admin";
import type { PilotOperationType } from "@/lib/pilot-leads";
import { cn } from "@/lib/utils";

export type PilotLeadRow = {
  id: string;
  name: string;
  whatsapp_normalized: string;
  restaurant_name: string;
  city: string;
  operation_type: PilotOperationType;
  status: PilotLeadStatus;
  source: string;
  created_at: string;
  linked_user_id: string | null;
  admin_note: string | null;
};

const STATUS_STYLES: Record<PilotLeadStatus, string> = {
  novo: "bg-brand-soft text-brand",
  contatado: "bg-amber-100 text-amber-900",
  onboarding: "bg-sky-100 text-sky-900",
  piloto_ativo: "bg-emerald-100 text-emerald-900",
  recusado: "bg-red-100 text-red-900",
  arquivado: "bg-surface-muted text-text-secondary",
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function PilotosQueue({ initialLeads }: { initialLeads: PilotLeadRow[] }) {
  const [leads, setLeads] = useState(initialLeads);
  const [filter, setFilter] = useState<PilotLeadStatus | "todos">("todos");
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const counts = useMemo(() => {
    const map = new Map<PilotLeadStatus, number>();
    for (const lead of leads) map.set(lead.status, (map.get(lead.status) ?? 0) + 1);
    return map;
  }, [leads]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (filter !== "todos" && lead.status !== filter) return false;
      if (!term) return true;
      return [lead.name, lead.restaurant_name, lead.city]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [leads, filter, search]);

  async function patchLead(
    id: string,
    payload: { status?: PilotLeadStatus; adminNote?: string },
  ) {
    setSavingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/pilotos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; message?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.message ?? "Não foi possível salvar. Tente de novo.");
        return false;
      }
      setLeads((current) =>
        current.map((lead) =>
          lead.id === id
            ? {
                ...lead,
                status: payload.status ?? lead.status,
                admin_note:
                  payload.adminNote !== undefined ? payload.adminNote : lead.admin_note,
              }
            : lead,
        ),
      );
      return true;
    } catch {
      setError("Não foi possível salvar. Verifique a conexão e tente de novo.");
      return false;
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por status">
        <FilterChip
          label={`Todos (${leads.length})`}
          active={filter === "todos"}
          onClick={() => setFilter("todos")}
        />
        {PILOT_LEAD_STATUSES.map((status) => (
          <FilterChip
            key={status}
            label={`${PILOT_LEAD_STATUS_LABELS[status]} (${counts.get(status) ?? 0})`}
            active={filter === status}
            onClick={() => setFilter(status)}
          />
        ))}
      </div>

      <label className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3">
        <Search className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Buscar por nome, restaurante ou cidade"
          className="w-full min-w-0 bg-transparent text-sm text-text-primary outline-none placeholder:text-text-muted"
        />
      </label>

      {error ? (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
          {error}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface px-4 py-8 text-center text-sm text-text-secondary">
          Nenhum lead neste filtro ainda.
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map((lead) => {
            const whatsappLink = buildPilotLeadWhatsappLink({
              name: lead.name,
              restaurant: lead.restaurant_name,
              whatsappNormalized: lead.whatsapp_normalized,
            });
            const noteDraft = noteDrafts[lead.id] ?? lead.admin_note ?? "";
            const noteChanged = noteDraft !== (lead.admin_note ?? "");
            return (
              <li
                key={lead.id}
                className="rounded-2xl border border-border bg-surface p-4 shadow-subtle sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-text-primary">
                      {lead.restaurant_name}
                    </p>
                    <p className="mt-0.5 text-sm text-text-secondary">
                      {lead.name} · {lead.city} ·{" "}
                      {PILOT_OPERATION_LABELS[lead.operation_type]}
                    </p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {formatWhatsappDisplay(lead.whatsapp_normalized)} · origem{" "}
                      {lead.source} · {formatDate(lead.created_at)} ·{" "}
                      {lead.linked_user_id ? "conta criada" : "sem conta ainda"}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold",
                      STATUS_STYLES[lead.status],
                    )}
                  >
                    {PILOT_LEAD_STATUS_LABELS[lead.status]}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <a
                    href={whatsappLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition-opacity hover:opacity-90"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Chamar no WhatsApp
                  </a>
                  <label className="sr-only" htmlFor={`status-${lead.id}`}>
                    Status do lead
                  </label>
                  <select
                    id={`status-${lead.id}`}
                    value={lead.status}
                    disabled={savingId === lead.id}
                    onChange={(event) =>
                      void patchLead(lead.id, {
                        status: event.target.value as PilotLeadStatus,
                      })
                    }
                    className="rounded-full border border-border bg-surface px-3 py-2 text-sm font-medium text-text-primary"
                  >
                    {PILOT_LEAD_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {PILOT_LEAD_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    value={noteDraft}
                    onChange={(event) =>
                      setNoteDrafts((current) => ({
                        ...current,
                        [lead.id]: event.target.value,
                      }))
                    }
                    placeholder="Observação curta do contato (ex.: pediu pra chamar amanhã)"
                    maxLength={500}
                    className="w-full min-w-0 rounded-xl border border-border bg-surface-muted px-3 py-2 text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-brand"
                  />
                  <button
                    type="button"
                    disabled={!noteChanged || savingId === lead.id}
                    onClick={() => void patchLead(lead.id, { adminNote: noteDraft })}
                    className="shrink-0 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-text-primary transition-colors enabled:hover:bg-surface-muted disabled:opacity-40"
                  >
                    Salvar observação
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
        active
          ? "bg-brand text-brand-foreground"
          : "border border-border bg-surface text-text-secondary hover:text-text-primary",
      )}
    >
      {label}
    </button>
  );
}
