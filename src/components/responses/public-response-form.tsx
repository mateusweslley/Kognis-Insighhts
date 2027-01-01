"use client";

import { useEffect, useState, type FormEvent } from "react";

import {
  clearPendingCoupon,
  CouponContactPopup,
  loadPendingCoupon,
  savePendingCoupon,
} from "@/components/responses/coupon-contact-popup";
import { SubmissionCompletionCard } from "@/components/responses/submission-completion-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getOrCreateAnonymousDeviceHash } from "@/lib/anonymous-device-hash";
import { publicRewardRuleText } from "@/lib/campaign-utils";
import { submitPublicSurveyResponse } from "@/lib/submission-gateway";
import type { ResponseAnswers } from "@/types/response";
import type { PublicRewardConfig } from "@/types/campaign";
import type {
  CouponFinalizationResult,
  IssuedRewardPayload,
  PendingCouponClaim,
  SubmissionEligibilityStatus,
} from "@/types/submission";

type PublicResponseFormProps = {
  surveyId: string;
  isPreview?: boolean;
  rewardConfig?: PublicRewardConfig | null;
};

export function PublicResponseForm({ surveyId, isPreview = false, rewardConfig = null }: PublicResponseFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [submissionKey] = useState(() => createSubmissionKey());
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [issuedReward, setIssuedReward] = useState<IssuedRewardPayload | null>(null);
  const [completionMessage, setCompletionMessage] = useState<string | null>(null);
  const [responseId, setResponseId] = useState<string | null>(null);
  const [pendingClaim, setPendingClaim] = useState<PendingCouponClaim | null>(null);
  const [rewardStatus, setRewardStatus] = useState<SubmissionEligibilityStatus | null>(null);
  const [contactFlowDone, setContactFlowDone] = useState(false);
  const [dismissedRequired, setDismissedRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isPreview) return;
    const stored = loadPendingCoupon(surveyId);
    if (!stored) return;
    setPendingClaim(stored.pendingClaim);
    setResponseId(stored.responseId);
    setName(stored.customerName);
    setEmail(stored.initialEmail);
    setRewardStatus("pending_contact");
    setIsSubmitted(true);
  }, [isPreview, surveyId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isPreview) {
      return;
    }

    setError(null);
    setIsLoading(true);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const parsedRating = Number(rating);
    const trimmedComment = comment.trim();

    if (!trimmedName) {
      setError("Informe seu nome para enviar a resposta.");
      setIsLoading(false);
      return;
    }

    if (!parsedRating || parsedRating < 1 || parsedRating > 5) {
      setError("Escolha uma nota de satisfação de 1 a 5.");
      setIsLoading(false);
      return;
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Informe um e-mail valido ou deixe o campo em branco.");
      setIsLoading(false);
      return;
    }

    const answers: ResponseAnswers = {
      name: trimmedName,
      email: trimmedEmail || undefined,
      rating: parsedRating,
      comment: trimmedComment || undefined,
    };

    const result = await submitPublicSurveyResponse({
      surveyId,
      answers,
      submissionKey,
      deviceHash: await getOrCreateAnonymousDeviceHash({ scope: surveyId }),
    });

    if (result.error || !result.submitted) {
      setError(result.error ?? "Não foi possível enviar sua resposta agora. Tente novamente.");
      setIsLoading(false);
      return;
    }

    setIssuedReward(result.reward);
    setCompletionMessage(result.completionMessage);
    setResponseId(result.responseId);
    setRewardStatus(result.rewardStatus ?? null);
    setPendingClaim(result.pendingClaim ?? null);
    setContactFlowDone(false);
    setDismissedRequired(false);
    if (result.pendingClaim) {
      savePendingCoupon(surveyId, {
        pendingClaim: result.pendingClaim,
        responseId: result.responseId,
        customerName: trimmedName,
        initialEmail: trimmedEmail,
        initialPhone: "",
      });
    } else {
      clearPendingCoupon(surveyId);
    }
    setIsSubmitted(true);
    setIsLoading(false);
  }

  function handleCouponResolved(result: CouponFinalizationResult) {
    clearPendingCoupon(surveyId);
    setPendingClaim(null);
    setDismissedRequired(false);
    setContactFlowDone(true);
    setIssuedReward(result.reward);
    setResponseId(result.responseId ?? responseId);
    setCompletionMessage(result.completionMessage ?? result.error ?? completionMessage);
    setRewardStatus(
      result.status === "issued"
        ? "issued"
        : result.status === "already_claimed"
          ? "already_claimed"
          : result.status === "skipped_no_coupon"
            ? "not_applicable"
            : rewardStatus,
    );
  }

  if (isSubmitted) {
    if (pendingClaim) {
      return (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Pesquisa enviada</CardTitle>
              <CardDescription>
                {dismissedRequired
                  ? "Sua resposta foi registrada. Seu cupom continua reservado por alguns minutos se você quiser deixar o contato."
                  : "Sua resposta foi registrada. Falta só decidir sobre o contato para o cupom."}
              </CardDescription>
            </CardHeader>
            {dismissedRequired ? (
              <CardContent>
                <Button
                  type="button"
                  className="h-12 w-full text-base"
                  onClick={() => setDismissedRequired(false)}
                >
                  Deixar contato para liberar o cupom
                </Button>
              </CardContent>
            ) : null}
          </Card>
          {!dismissedRequired ? (
            <CouponContactPopup
              pendingClaim={pendingClaim}
              initialName={name.trim()}
              initialEmail={email.trim()}
              onResolved={handleCouponResolved}
              onDismissRequired={() => setDismissedRequired(true)}
            />
          ) : null}
        </>
      );
    }
    return (
      <SubmissionCompletionCard
        reward={issuedReward}
        completionMessage={completionMessage}
        surveyId={surveyId}
        responseId={responseId}
        customerName={name.trim()}
        title="Pesquisa enviada"
        showProfileInvite={
          !contactFlowDone && rewardStatus !== "already_claimed" && rewardStatus !== "out_of_stock"
        }
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{isPreview ? "Preview da pesquisa" : "Responder pesquisa"}</CardTitle>
        <CardDescription>
          {isPreview
            ? "Visualização administrativa. Nenhuma resposta será salva."
            : "Leva menos de um minuto. Seus dados ajudam a empresa a melhorar a experiencia."}
        </CardDescription>
        {!isPreview && publicRewardRuleText(rewardConfig) ? (
          <p className="mt-3 rounded-xl border border-brand/30 bg-brand-soft/60 px-4 py-3 text-sm font-medium leading-6 text-text-primary">
            {rewardConfig?.rewardTitle ? (
              <strong>Você pode receber: {rewardConfig.rewardTitle}. </strong>
            ) : null}
            {publicRewardRuleText(rewardConfig)}
          </p>
        ) : null}
      </CardHeader>
      <CardContent>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="response-name">Nome</Label>
            <Input
              id="response-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Seu nome"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="response-email">E-mail</Label>
            <Input
              id="response-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="contato@empresa.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="response-rating">Nota de satisfação</Label>
            <select
              id="response-rating"
              value={rating}
              onChange={(event) => setRating(event.target.value)}
              className="flex h-11 w-full rounded-md border border-input bg-surface px-3 py-2 text-base text-text-primary outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 md:text-sm"
              required
            >
              <option value="" className="bg-surface text-text-primary">
                Escolha uma nota
              </option>
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value} className="bg-surface text-text-primary">
                  {value}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="response-comment">Comentário</Label>
            <textarea
              id="response-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Conte sua experiencia"
              className="min-h-28 w-full rounded-md border border-input bg-surface px-3 py-2 text-base text-text-primary outline-none transition-colors placeholder:text-text-muted focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20 md:text-sm"
            />
          </div>
          {error ? (
            <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {error}
            </p>
          ) : null}
          {isPreview ? (
            <p className="rounded-md border border-success/20 bg-success-soft px-3 py-2 text-sm text-success">
              Preview administrativo: o envio de respostas está desativado.
            </p>
          ) : (
            <Button className="w-full" type="submit" disabled={isLoading}>
              {isLoading
                ? "Enviando..."
                : rewardConfig
                  ? "Enviar e ver meu cupom"
                  : "Enviar resposta"}
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}

function createSubmissionKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
