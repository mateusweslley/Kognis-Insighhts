"use client";

import { ArrowLeft, Check, Gift } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  clearPendingCoupon,
  CouponContactPopup,
  loadPendingCoupon,
  savePendingCoupon,
} from "@/components/responses/coupon-contact-popup";
import { SubmissionCompletionCard } from "@/components/responses/submission-completion-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getOrCreateAnonymousDeviceHash } from "@/lib/anonymous-device-hash";
import {
  validatePublicSurveyAnswers,
  validatePublicSurveyQuestion,
  type PublicSurveyFormValues,
} from "@/lib/public-survey-validation";
import { publicRewardRuleText } from "@/lib/campaign-utils";
import { submitPublicSurveyResponse } from "@/lib/submission-gateway";
import type { PublicRewardConfig } from "@/types/campaign";
import type {
  CouponFinalizationResult,
  IssuedRewardPayload,
  PendingCouponClaim,
  SubmissionEligibilityStatus,
} from "@/types/submission";
import type { SurveyQuestion } from "@/types/survey-question";

type DynamicPublicResponseFormProps = {
  surveyId: string;
  questions: SurveyQuestion[];
  isPreview?: boolean;
  establishmentName?: string | null;
  surveyTitle?: string;
  surveyDescription?: string | null;
  rewardConfig?: PublicRewardConfig | null;
};

const AUTO_ADVANCE_DELAY_MS = 300;

export function DynamicPublicResponseForm({
  surveyId,
  questions,
  isPreview = false,
  establishmentName = null,
  surveyTitle,
  surveyDescription = null,
  rewardConfig = null,
}: DynamicPublicResponseFormProps) {
  const [values, setValues] = useState<PublicSurveyFormValues>({});
  // -1 = abertura; 0..n-1 = pergunta atual
  const [step, setStep] = useState(-1);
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
  const [restoredName, setRestoredName] = useState("");
  const [restoredEmail, setRestoredEmail] = useState("");
  const [restoredPhone, setRestoredPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const advanceTimer = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const total = questions.length;
  const question = step >= 0 ? questions[step] : null;
  const isLastStep = step === total - 1;

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (isPreview) return;
    const stored = loadPendingCoupon(surveyId);
    if (!stored) return;
    setPendingClaim(stored.pendingClaim);
    setResponseId(stored.responseId);
    setRestoredName(stored.customerName);
    setRestoredEmail(stored.initialEmail);
    setRestoredPhone(stored.initialPhone);
    setRewardStatus("pending_contact");
    setIsSubmitted(true);
  }, [isPreview, surveyId]);

  useEffect(
    () => () => {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    },
    [],
  );

  function goToStep(next: number) {
    setError(null);
    setStep(Math.max(-1, Math.min(next, total - 1)));
  }

  function updateValue(questionId: string, value: string) {
    setValues((current) => ({ ...current, [questionId]: value }));
    setError(null);
  }

  function handleSelect(current: SurveyQuestion, value: string) {
    updateValue(current.id, value);

    if (step < total - 1) {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
      advanceTimer.current = window.setTimeout(() => goToStep(step + 1), AUTO_ADVANCE_DELAY_MS);
    }
  }

  function handleContinue() {
    if (!question) return;

    const validationError = validatePublicSurveyQuestion(question, values[question.id] ?? "");
    if (validationError) {
      setError(validationError);
      return;
    }

    goToStep(step + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isPreview || isLoading) {
      return;
    }

    const validation = validatePublicSurveyAnswers(questions, values);

    if (validation.error) {
      const errorIndex = questions.findIndex((item) => item.id === validation.errorQuestionId);
      if (errorIndex >= 0) setStep(errorIndex);
      setError(validation.error);
      return;
    }

    setError(null);
    setIsLoading(true);

    const result = await submitPublicSurveyResponse({
      surveyId,
      answers: {
        mode: "dynamic",
        answers: validation.answers,
      },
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
        customerName: findCustomerName(questions, values),
        initialEmail: findCustomerAnswer(questions, values, "email"),
        initialPhone: findCustomerAnswer(questions, values, "phone"),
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
    const customerName = findCustomerName(questions, values) || restoredName;
    if (pendingClaim) {
      return (
        <>
          <Card>
            <CardContent className="space-y-4 px-5 py-6 text-center sm:px-7">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                <Check className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-text-primary">Pesquisa enviada</h2>
                <p className="text-base leading-6 text-text-secondary">
                  {dismissedRequired
                    ? "Sua resposta foi registrada. Seu cupom continua reservado por alguns minutos se você quiser deixar o contato."
                    : "Sua resposta foi registrada. Falta só decidir sobre o contato para o cupom."}
                </p>
              </div>
              {dismissedRequired ? (
                <Button
                  type="button"
                  className="h-12 w-full text-base"
                  onClick={() => setDismissedRequired(false)}
                >
                  Deixar contato para liberar o cupom
                </Button>
              ) : null}
            </CardContent>
          </Card>
          {!dismissedRequired ? (
            <CouponContactPopup
              pendingClaim={pendingClaim}
              initialName={customerName}
              initialEmail={findCustomerAnswer(questions, values, "email") || restoredEmail}
              initialPhone={findCustomerAnswer(questions, values, "phone") || restoredPhone}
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
        customerName={customerName}
        title="Pesquisa enviada"
        showProfileInvite={
          !contactFlowDone && rewardStatus !== "already_claimed" && rewardStatus !== "out_of_stock"
        }
      />
    );
  }

  return (
    <Card>
      <CardContent className="px-5 py-6 sm:px-7">
        <form onSubmit={handleSubmit} noValidate>
          {step === -1 ? (
            <div key="intro" className="survey-step-enter space-y-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
                {rewardConfig ? <Gift className="h-7 w-7" /> : <Check className="h-7 w-7" />}
              </div>
              <div className="space-y-2">
                {establishmentName ? (
                  <p className="text-sm font-semibold uppercase tracking-wide text-brand">
                    {establishmentName}
                  </p>
                ) : null}
                <h2
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-2xl font-bold leading-tight text-text-primary outline-none"
                >
                  {surveyTitle || "Como foi sua experiência hoje?"}
                </h2>
                <p className="text-base leading-6 text-text-secondary">
                  {surveyDescription || "Responda em menos de 1 minuto."}
                </p>
                {publicRewardRuleText(rewardConfig) ? (
                  <p className="rounded-xl border border-brand/30 bg-brand-soft/60 px-4 py-3 text-left text-sm font-medium leading-6 text-text-primary">
                    {rewardConfig?.rewardTitle ? (
                      <strong>Você pode receber: {rewardConfig.rewardTitle}. </strong>
                    ) : null}
                    {publicRewardRuleText(rewardConfig)}
                  </p>
                ) : null}
              </div>
              {isPreview ? (
                <p className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-sm font-medium text-success">
                  Preview administrativo: nenhuma resposta será salva.
                </p>
              ) : null}
              <Button
                type="button"
                className="h-12 w-full text-base"
                onClick={() => goToStep(0)}
              >
                Começar
              </Button>
              <p className="text-sm text-text-muted">
                {total} {total === 1 ? "pergunta rápida" : "perguntas rápidas"}
              </p>
            </div>
          ) : question ? (
            <div key={question.id} className="survey-step-enter space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(step - 1)}
                    aria-label="Voltar"
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-border-strong bg-surface text-text-primary transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                  <p className="text-sm font-semibold text-text-secondary" aria-live="polite">
                    {step + 1} de {total}
                  </p>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-brand-soft"
                  role="progressbar"
                  aria-valuemin={1}
                  aria-valuemax={total}
                  aria-valuenow={step + 1}
                  aria-label={`Pergunta ${step + 1} de ${total}`}
                >
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-300"
                    style={{ width: `${((step + 1) / total) * 100}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <h2
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-xl font-bold leading-snug text-text-primary outline-none"
                >
                  <Label htmlFor={`question-${question.id}`} className="text-xl font-bold">
                    {question.title}
                    {!question.required ? (
                      <span className="font-semibold text-text-muted"> (opcional)</span>
                    ) : null}
                  </Label>
                </h2>
                {question.description ? (
                  <p className="text-sm leading-6 text-text-secondary">{question.description}</p>
                ) : null}
              </div>

              <QuestionField
                question={question}
                value={values[question.id] ?? ""}
                onChange={(value) => updateValue(question.id, value)}
                onSelect={(value) => handleSelect(question, value)}
              />

              {error ? (
                <p
                  role="alert"
                  className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
                >
                  {error}
                </p>
              ) : null}

              {isPreview && isLastStep ? (
                <p className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-sm font-medium text-success">
                  Preview administrativo: o envio de respostas está desativado.
                </p>
              ) : isLastStep ? (
                <Button type="submit" className="h-12 w-full text-base" disabled={isLoading}>
                  {isLoading
                    ? "Enviando..."
                    : rewardConfig
                      ? "Enviar e ver meu cupom"
                      : "Enviar resposta"}
                </Button>
              ) : question.type === "rating" ||
                question.type === "rating_10" ||
                question.type === "single_choice" ? (
                values[question.id] ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 w-full text-base"
                    onClick={handleContinue}
                  >
                    Continuar
                  </Button>
                ) : null
              ) : (
                <Button
                  type="button"
                  className="h-12 w-full text-base"
                  onClick={handleContinue}
                >
                  {!question.required && !(values[question.id] ?? "").trim()
                    ? "Pular"
                    : "Continuar"}
                </Button>
              )}
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function QuestionField({
  question,
  value,
  onChange,
  onSelect,
}: {
  question: SurveyQuestion;
  value: string;
  onChange: (value: string) => void;
  onSelect: (value: string) => void;
}) {
  if (question.type === "long_text") {
    return (
      <textarea
        id={`question-${question.id}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Conte rapidamente o que achou..."
        className="min-h-28 w-full rounded-md border border-input bg-surface px-3 py-3 text-base text-text-primary outline-none transition-colors placeholder:text-text-muted focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
      />
    );
  }

  if (question.type === "single_choice") {
    return (
      <div id={`question-${question.id}`} className="grid gap-2" role="radiogroup">
        {question.options.map((option) => {
          const selected = value === option;
          return (
            <label
              key={option}
              className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-base font-medium text-text-primary transition-colors ${
                selected
                  ? "border-brand bg-brand-soft"
                  : "border-border bg-surface hover:border-border-strong"
              }`}
            >
              <input
                type="radio"
                name={`question-${question.id}`}
                value={option}
                checked={selected}
                onChange={(event) => onSelect(event.target.value)}
                className="sr-only"
              />
              <span className="flex-1">{option}</span>
              {selected ? <Check className="h-5 w-5 shrink-0 text-brand" /> : null}
            </label>
          );
        })}
      </div>
    );
  }

  if (question.type === "rating") {
    return (
      <RatingField
        questionId={question.id}
        options={[1, 2, 3, 4, 5]}
        columns={5}
        value={value}
        onSelect={onSelect}
        lowLabel="Ruim"
        highLabel="Excelente"
      />
    );
  }

  if (question.type === "rating_10") {
    return (
      <RatingField
        questionId={question.id}
        options={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
        columns={6}
        value={value}
        onSelect={onSelect}
        lowLabel="Ruim"
        highLabel="Excelente"
      />
    );
  }

  if (question.type === "email") {
    return (
      <Input
        id={`question-${question.id}`}
        type="email"
        inputMode="email"
        autoComplete="email"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="voce@exemplo.com"
        className="h-12 text-base"
      />
    );
  }

  if (question.type === "phone") {
    return (
      <Input
        id={`question-${question.id}`}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={value}
        onChange={(event) => onChange(formatPhone(event.target.value))}
        placeholder="(11) 91234-5678"
        className="h-12 text-base"
      />
    );
  }

  if (question.type === "number") {
    return (
      <Input
        id={`question-${question.id}`}
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(event) => onChange(sanitizeNumberInput(event.target.value))}
        placeholder="0"
        className="h-12 text-base"
      />
    );
  }

  if (question.type === "full_name") {
    return (
      <Input
        id={`question-${question.id}`}
        type="text"
        autoComplete="name"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Ex.: Ana Silva"
        className="h-12 text-base"
      />
    );
  }

  return (
    <Input
      id={`question-${question.id}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-12 text-base"
    />
  );
}

function RatingField({
  questionId,
  options,
  columns,
  value,
  onSelect,
  lowLabel,
  highLabel,
}: {
  questionId: string;
  options: number[];
  columns: number;
  value: string;
  onSelect: (value: string) => void;
  lowLabel: string;
  highLabel: string;
}) {
  return (
    <div className="space-y-2">
      <div
        id={`question-${questionId}`}
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        role="radiogroup"
      >
        {options.map((option) => {
          const optionValue = String(option);
          const selected = value === optionValue;

          return (
            <label
              key={option}
              className={`flex h-14 cursor-pointer items-center justify-center rounded-xl border-2 text-lg font-bold transition-colors ${
                selected
                  ? "border-brand bg-brand text-brand-foreground"
                  : "border-border bg-surface text-text-primary hover:border-border-strong"
              }`}
            >
              <input
                type="radio"
                name={`question-${questionId}`}
                value={optionValue}
                checked={selected}
                onChange={(event) => onSelect(event.target.value)}
                className="sr-only"
              />
              {option}
            </label>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-sm font-medium text-text-secondary">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);

  if (digits.length === 0) {
    return "";
  }

  if (digits.length <= 2) {
    return `(${digits}`;
  }

  if (digits.length <= 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }

  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }

  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function sanitizeNumberInput(value: string): string {
  // Aceita apenas dígitos e um único separador decimal (ponto ou vírgula).
  const cleaned = value.replace(/[^\d.,]/g, "").replace(/,/g, ".");

  if (cleaned === "") {
    return "";
  }

  const [integerPart, ...decimalParts] = cleaned.split(".");

  if (decimalParts.length === 0) {
    return integerPart;
  }

  return `${integerPart}.${decimalParts.join("")}`;
}

function createSubmissionKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function findCustomerName(questions: SurveyQuestion[], values: PublicSurveyFormValues): string {
  const nameQuestion = questions.find((question) => question.type === "full_name");
  return nameQuestion ? (values[nameQuestion.id] ?? "").trim() : "";
}

function findCustomerAnswer(
  questions: SurveyQuestion[],
  values: PublicSurveyFormValues,
  type: "email" | "phone",
): string {
  const question = questions.find((item) => item.type === type);
  return question ? (values[question.id] ?? "").trim() : "";
}
