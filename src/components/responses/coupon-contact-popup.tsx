"use client";

import { Gift, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeEmail, normalizeWhatsapp } from "@/lib/customer-profiles";
import { finalizeCouponClaim } from "@/lib/submission-gateway";
import type {
  CouponFinalizationResult,
  PendingCouponClaim,
} from "@/types/submission";

export type StoredPendingCoupon = {
  pendingClaim: PendingCouponClaim;
  responseId: string | null;
  customerName: string;
  initialEmail: string;
  initialPhone: string;
};

const storageKey = (surveyId: string) => `kognis:pending-coupon:${surveyId}`;

export function savePendingCoupon(surveyId: string, value: StoredPendingCoupon) {
  try {
    window.sessionStorage.setItem(storageKey(surveyId), JSON.stringify(value));
  } catch {
    // A reserva continua válida no servidor mesmo sem restauração após reload.
  }
}

export function loadPendingCoupon(surveyId: string): StoredPendingCoupon | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(surveyId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPendingCoupon;
    const expiresAt = parsed.pendingClaim?.pendingExpiresAt;
    if (!parsed.pendingClaim?.token || (expiresAt && new Date(expiresAt).getTime() <= Date.now())) {
      window.sessionStorage.removeItem(storageKey(surveyId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingCoupon(surveyId: string) {
  try {
    window.sessionStorage.removeItem(storageKey(surveyId));
  } catch {
    // Sem impacto no fluxo principal.
  }
}

export function CouponContactPopup({
  pendingClaim,
  initialName = "",
  initialEmail = "",
  initialPhone = "",
  onResolved,
  onDismissRequired,
}: {
  pendingClaim: PendingCouponClaim;
  initialName?: string;
  initialEmail?: string;
  initialPhone?: string;
  onResolved: (result: CouponFinalizationResult, contactProvided: boolean) => void;
  onDismissRequired: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState(initialEmail);
  const [offersConsent, setOffersConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const needsPhone = pendingClaim.contactCaptureMode !== "email";
  const needsEmail = pendingClaim.contactCaptureMode !== "phone";
  const exitLabel = pendingClaim.couponRequiresContact
    ? "Não quero deixar contato"
    : "Agora não";

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  async function finish(action: "contact" | "skip") {
    if (loading) return;
    setError(null);

    if (action === "contact") {
      if (name.trim().length === 1) {
        setError("Informe seu nome completo ou volte e toque em Pular nome.");
        return;
      }
      if (needsPhone && !normalizeWhatsapp(phone)) {
        setError("Informe um telefone/WhatsApp válido com DDD.");
        return;
      }
      if (needsEmail && !normalizeEmail(email)) {
        setError("Informe um e-mail válido.");
        return;
      }
    }

    setLoading(true);
    const result = await finalizeCouponClaim({
      token: pendingClaim.token,
      action,
      name: action === "contact" ? name.trim() || null : null,
      whatsapp: action === "contact" && needsPhone ? phone : null,
      email: action === "contact" && needsEmail ? email : null,
      offersConsent: action === "contact" ? offersConsent : false,
    });
    setLoading(false);

    if (
      result.status === "issued" ||
      result.status === "skipped_no_coupon" ||
      result.status === "already_claimed" ||
      result.status === "expired" ||
      result.status === "invalid_token"
    ) {
      onResolved(result, action === "contact");
      return;
    }

    // Erro de rede/validação/conflito: mantém todos os campos para retry,
    // sem reenviar a pesquisa.
    setError(result.error ?? "Não foi possível liberar seu cupom agora. Tente novamente.");
  }

  function handleExit() {
    if (loading) return;
    if (pendingClaim.couponRequiresContact) {
      // Não cancela no servidor aqui: a tela final permite reabrir enquanto a
      // reserva de 30 minutos estiver válida. Se abandonar, ela expira.
      onDismissRequired();
      return;
    }
    void finish("skip");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      handleExit();
      return;
    }
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => !element.hasAttribute("disabled"));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (
      event.shiftKey &&
      (document.activeElement === first || document.activeElement === headingRef.current)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleNameSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim().length === 1) {
      setError("Informe seu nome completo ou toque em Pular nome.");
      return;
    }
    setStep(2);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleExit();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="coupon-contact-title"
        aria-describedby="coupon-contact-description"
        onKeyDown={handleKeyDown}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface px-5 py-6 shadow-2xl sm:rounded-3xl sm:px-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
            <Gift className="h-6 w-6" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={handleExit}
            disabled={loading}
            aria-label={exitLabel}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-sm font-bold uppercase tracking-wide text-brand">
          Pesquisa enviada
        </p>
        <h2
          id="coupon-contact-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-1 text-2xl font-extrabold leading-tight text-text-primary outline-none"
        >
          {step === 1 ? "Quer deixar seu nome?" : "Para onde associamos seu cupom?"}
        </h2>
        <p id="coupon-contact-description" className="mt-2 text-base leading-6 text-text-secondary">
          {pendingClaim.rewardTitle ? (
            <>
              Seu cupom <strong className="text-text-primary">{pendingClaim.rewardTitle}</strong>{" "}
              está reservado.{" "}
            </>
          ) : (
            "Seu cupom está reservado. "
          )}
          {pendingClaim.couponRequiresContact
            ? "Deixe o contato pedido pela empresa para liberar o código. Sua avaliação já foi registrada."
            : "Deixe seu contato para a empresa associar a resposta ao cupom — ou receba sem cadastro."}
        </p>
        <p className="mt-2 text-sm font-medium text-text-secondary" aria-live="polite">
          Etapa {step} de 2
        </p>

        {step === 1 ? (
          <form className="mt-5 space-y-4" onSubmit={handleNameSubmit} noValidate>
            <div className="space-y-2">
              <Label htmlFor="coupon-contact-name">
                Nome <span className="font-semibold text-text-muted">(opcional)</span>
              </Label>
              <Input
                id="coupon-contact-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                placeholder="Ex.: Ana Silva"
                className="h-12 text-base"
              />
            </div>
            {error ? <ErrorMessage message={error} /> : null}
            <Button type="submit" className="h-12 w-full text-base" disabled={loading}>
              Continuar
            </Button>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="secondary"
                className="h-12 text-base"
                disabled={loading}
                onClick={() => {
                  setName("");
                  setError(null);
                  setStep(2);
                }}
              >
                Pular nome
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="h-12 text-base"
                disabled={loading}
                onClick={handleExit}
              >
                {loading && !pendingClaim.couponRequiresContact ? "Liberando..." : exitLabel}
              </Button>
            </div>
          </form>
        ) : (
          <form
            className="mt-5 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void finish("contact");
            }}
            noValidate
          >
            {needsPhone ? (
              <div className="space-y-2">
                <Label htmlFor="coupon-contact-phone">Telefone/WhatsApp</Label>
                <Input
                  id="coupon-contact-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="(85) 99999-9999"
                  className="h-12 text-base"
                />
              </div>
            ) : null}
            {needsEmail ? (
              <div className="space-y-2">
                <Label htmlFor="coupon-contact-email">E-mail</Label>
                <Input
                  id="coupon-contact-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="voce@exemplo.com"
                  className="h-12 text-base"
                />
              </div>
            ) : null}

            <label className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted px-3 py-3 text-sm leading-5 text-text-primary">
              <input
                type="checkbox"
                checked={offersConsent}
                onChange={(event) => setOffersConsent(event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0"
              />
              <span>
                <strong>Quero receber ofertas e novidades</strong> desta empresa. Opcional e
                separado do contato para liberar o cupom.
              </span>
            </label>

            <p className="text-sm leading-5 text-text-secondary">
              Usaremos o contato para associar sua resposta e acompanhar este cupom. Você pode
              pedir para sair a qualquer momento.
            </p>
            {error ? <ErrorMessage message={error} /> : null}
            <Button type="submit" className="h-12 w-full text-base" disabled={loading}>
              {loading ? "Liberando seu cupom..." : "Receber meu cupom"}
            </Button>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="secondary"
                className="h-12 text-base"
                disabled={loading}
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
              >
                Voltar
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="h-12 text-base"
                disabled={loading}
                onClick={handleExit}
              >
                {exitLabel}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
    >
      {message}
    </p>
  );
}
