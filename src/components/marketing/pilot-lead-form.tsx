"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { savePilotLeadHandoff } from "@/lib/pilot-lead-handoff";
import {
  PILOT_LEAD_CONSENT_TEXT,
  validatePilotLead,
  type PilotOperationType,
} from "@/lib/pilot-leads";

type FormState = "idle" | "sending" | "success" | "error";

const operationOptions: { value: PilotOperationType; label: string }[] = [
  { value: "salao", label: "Salão" },
  { value: "delivery", label: "Delivery" },
  { value: "ambos", label: "Os dois" },
];

const inputClass =
  "h-12 w-full min-w-0 rounded-md border border-border bg-surface px-3 text-base text-text-primary outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/30";

export function PilotLeadForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<FormState>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState("");
  const [operationType, setOperationType] = useState<PilotOperationType | "">("");
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setState("idle");
    setErrors({});
    setErrorMessage("");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => firstFieldRef.current?.focus(), 50);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? ""),
      whatsapp: String(form.get("whatsapp") ?? ""),
      restaurant: String(form.get("restaurant") ?? ""),
      city: String(form.get("city") ?? ""),
      operationType,
      consent: form.get("consent") === "on",
      website: String(form.get("website") ?? ""),
    };

    const validation = validatePilotLead(payload);
    if (!validation.ok) {
      setErrors(validation.errors);
      setState("idle");
      return;
    }

    setErrors({});
    setState("sending");
    try {
      const response = await fetch("/api/pilot-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        leadId?: string;
        fields?: Record<string, string>;
        message?: string;
      };
      if (response.ok && result.ok) {
        // Ponte para a criação de conta: sessionStorage, sem PII na URL.
        savePilotLeadHandoff({
          leadId: result.leadId ?? null,
          name: payload.name.trim(),
          whatsapp: payload.whatsapp.trim(),
          restaurant: payload.restaurant.trim(),
          city: payload.city.trim(),
          operationType: validation.value.operationType,
        });
        setState("success");
        return;
      }
      if (result.fields) setErrors(result.fields);
      setErrorMessage(
        result.message ??
          "Não conseguimos registrar agora. Fale com a gente no Instagram @kognisinsights.",
      );
      setState("error");
    } catch {
      setErrorMessage(
        "Sem conexão para registrar agora. Fale com a gente no Instagram @kognisinsights que a gente te coloca no piloto por lá.",
      );
      setState("error");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-text-primary/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Quero participar do piloto da Kognis"
      onClick={onClose}
    >
      <div className="flex min-h-full items-start justify-center sm:items-center">
        <div
          className="max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-5 shadow-floating sm:max-h-[calc(100dvh-3rem)] sm:p-7"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-text-primary">
                Quero participar do piloto
              </h2>
              <p className="mt-1 text-sm leading-6 text-text-muted">
                Preenche rapidinho: a nossa equipe entra em contato pelo WhatsApp
                informado para apresentar a Kognis e configurar o piloto no seu
                restaurante.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar formulário"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {state === "success" ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="mx-auto h-14 w-14 text-success" />
              <h3 className="mt-4 text-lg font-semibold text-text-primary">
                Você entrou para o piloto gratuito 🎉
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-text-muted">
                Recebemos seus dados e o Mateus vai te chamar no WhatsApp
                informado. Quer adiantar? Crie sua conta agora: no onboarding a
                gente já configura o QR na mesa, a pesquisa e o cupom de retorno
                do piloto.
              </p>
              <Button asChild className="mt-6 min-h-12 w-full">
                <Link href="/cadastro">
                  Criar minha conta <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <p className="mt-4 text-sm text-text-muted">
                Já tem conta?{" "}
                <Link href="/login" className="font-semibold text-brand underline">
                  Entrar
                </Link>
              </p>
            </div>
          ) : (
            <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="lead-name" className="text-sm font-medium text-text-primary">
                  Seu nome
                </label>
                <input
                  ref={firstFieldRef}
                  id="lead-name"
                  name="name"
                  autoComplete="name"
                  className={inputClass}
                  placeholder="Como podemos te chamar?"
                />
                {errors.name ? <p className="mt-1 text-sm text-danger">{errors.name}</p> : null}
              </div>

              <div>
                <label htmlFor="lead-whatsapp" className="text-sm font-medium text-text-primary">
                  WhatsApp com DDD
                </label>
                <input
                  id="lead-whatsapp"
                  name="whatsapp"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  className={inputClass}
                  placeholder="(85) 99999-0000"
                />
                {errors.whatsapp ? (
                  <p className="mt-1 text-sm text-danger">{errors.whatsapp}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="lead-restaurant" className="text-sm font-medium text-text-primary">
                  Nome do restaurante
                </label>
                <input
                  id="lead-restaurant"
                  name="restaurant"
                  autoComplete="organization"
                  className={inputClass}
                  placeholder="Nome da casa"
                />
                {errors.restaurant ? (
                  <p className="mt-1 text-sm text-danger">{errors.restaurant}</p>
                ) : null}
              </div>

              <div>
                <label htmlFor="lead-city" className="text-sm font-medium text-text-primary">
                  Cidade
                </label>
                <input
                  id="lead-city"
                  name="city"
                  autoComplete="address-level2"
                  className={inputClass}
                  placeholder="Ex.: Maracanaú, Fortaleza…"
                />
                {errors.city ? <p className="mt-1 text-sm text-danger">{errors.city}</p> : null}
              </div>

              <fieldset>
                <legend className="text-sm font-medium text-text-primary">
                  Sua operação é…
                </legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {operationOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={operationType === option.value}
                      onClick={() => setOperationType(option.value)}
                      className={
                        operationType === option.value
                          ? "min-h-12 rounded-md border border-brand bg-brand-soft px-2 text-sm font-semibold text-brand"
                          : "min-h-12 rounded-md border border-border bg-surface px-2 text-sm font-medium text-text-secondary transition hover:border-brand/50"
                      }
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {errors.operationType ? (
                  <p className="mt-1 text-sm text-danger">{errors.operationType}</p>
                ) : null}
              </fieldset>

              {/* Honeypot anti-robô: invisível para pessoas. */}
              <div aria-hidden="true" className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden">
                <label>
                  Website
                  <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-md bg-surface-muted p-3 text-sm leading-6 text-text-secondary">
                <input
                  type="checkbox"
                  name="consent"
                  className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--brand))]"
                />
                <span>{PILOT_LEAD_CONSENT_TEXT.replace(" (v1)", "")}</span>
              </label>
              {errors.consent ? <p className="text-sm text-danger">{errors.consent}</p> : null}

              {state === "error" ? (
                <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm leading-6 text-danger">
                  {errorMessage}{" "}
                  <a
                    className="font-semibold underline"
                    href="https://www.instagram.com/kognisinsights/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir o Instagram
                  </a>
                </p>
              ) : null}

              <Button type="submit" size="lg" className="min-h-12 w-full" disabled={state === "sending"}>
                {state === "sending" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Enviando para o piloto…
                  </>
                ) : (
                  "Entrar para o piloto gratuito"
                )}
              </Button>
              <p className="text-center text-xs leading-5 text-text-muted">
                Sem preço e sem compromisso nesta fase. Seus dados são usados só para
                falar do piloto.
              </p>
              <p className="text-center text-sm text-text-muted">
                Já tem conta?{" "}
                <Link href="/login" className="font-semibold text-brand underline">
                  Entrar
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
