"use client";

import { Check, Copy, Gift } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CustomerProfileInvite } from "@/components/responses/customer-profile-invite";
import type { IssuedRewardPayload } from "@/types/submission";

type SubmissionCompletionCardProps = {
  reward?: IssuedRewardPayload | null;
  completionMessage?: string | null;
  surveyId?: string;
  responseId?: string | null;
  customerName?: string;
  showProfileInvite?: boolean;
  title?: string;
};

export function SubmissionCompletionCard({
  reward = null,
  completionMessage = null,
  surveyId,
  responseId,
  customerName = "",
  showProfileInvite = true,
  title = "Obrigado pela resposta!",
}: SubmissionCompletionCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopyCode() {
    if (!reward?.code) {
      return;
    }

    try {
      await navigator.clipboard.writeText(reward.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  if (!reward) {
    return (
      <Card>
        <CardContent className="space-y-4 px-5 py-6 text-center sm:px-7">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Check className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-text-primary">{title}</h2>
            <p className="text-base leading-6 text-text-secondary">
              {completionMessage || "Sua participação foi registrada com sucesso."}
            </p>
          </div>
          {showProfileInvite ? (
            <div className="text-left">
              {showProfileInvite ? (
          <CustomerProfileInvite surveyId={surveyId} responseId={responseId} initialName={customerName} />
        ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  const rewardTitle = reward.title || formatFallbackRewardTitle(reward);
  const displayMessage =
    reward.completion_message ||
    completionMessage ||
    "Tire um print ou anote o código para usar na próxima visita.";

  return (
    <Card>
      <CardContent className="space-y-5 px-5 py-6 sm:px-7">
        <div className="space-y-1 text-center">
          <h2 className="text-2xl font-bold text-text-primary">{title}</h2>
          <p className="text-base leading-6 text-text-secondary">{displayMessage}</p>
        </div>

        <div className="space-y-4 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/60 p-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
            <Gift className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <p className="text-3xl font-extrabold leading-tight text-text-primary">{rewardTitle}</p>
            {reward.description ? (
              <p className="text-base leading-6 text-text-secondary">{reward.description}</p>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border border-border bg-surface px-4 py-4">
            <p className="text-xs font-bold uppercase tracking-widest text-text-secondary">
              Seu código
            </p>
            <p className="break-all font-mono text-2xl font-extrabold tracking-wider text-text-primary sm:text-3xl">
              {reward.code}
            </p>
            <Button
              type="button"
              className="h-12 w-full text-base"
              onClick={handleCopyCode}
              aria-live="polite"
            >
              {copied ? (
                <>
                  <Check className="h-5 w-5" />
                  Código copiado!
                </>
              ) : (
                <>
                  <Copy className="h-5 w-5" />
                  Copiar código
                </>
              )}
            </Button>
          </div>

          {reward.instructions ? (
            <p className="text-base leading-6 text-text-primary">{reward.instructions}</p>
          ) : (
            <p className="text-base leading-6 text-text-primary">
              Apresente o código no caixa na próxima visita.
            </p>
          )}

          {reward.expires_at ? (
            <p className="text-base font-semibold text-text-primary">
              Válido até {formatExpirationDate(reward.expires_at)}
            </p>
          ) : null}

          {reward.terms ? (
            <p className="border-t border-brand/20 pt-3 text-sm leading-5 text-text-secondary">
              {reward.terms}
            </p>
          ) : null}
        </div>

        {showProfileInvite ? (
          <CustomerProfileInvite surveyId={surveyId} responseId={responseId} initialName={customerName} />
        ) : null}
      </CardContent>
    </Card>
  );
}

function formatFallbackRewardTitle(reward: IssuedRewardPayload): string {
  if (reward.type === "percentage" && typeof reward.value === "number") {
    return `${reward.value}% de desconto`;
  }

  if (reward.type === "fixed_amount" && typeof reward.value === "number") {
    return `R$ ${reward.value.toFixed(2).replace(".", ",")} de desconto`;
  }

  if (reward.type === "gift") {
    return "Brinde especial";
  }

  return "Benefício liberado";
}

function formatExpirationDate(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}
