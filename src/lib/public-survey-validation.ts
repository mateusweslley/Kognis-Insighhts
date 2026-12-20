import type { DynamicResponseValue } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

export type PublicSurveyFormValues = Record<string, string>;

/**
 * Valida uma única pergunta do fluxo por etapas da pesquisa pública.
 * Retorna a mensagem de erro legível para o cliente ou null quando ok.
 * O contrato de envio não muda: `validatePublicSurveyAnswers` continua
 * produzindo o mesmo mapa de respostas de antes da reforma.
 */
export function validatePublicSurveyQuestion(
  question: SurveyQuestion,
  rawValue: string,
): string | null {
  const value = rawValue.trim();

  if (question.required && !value) {
    return "Responda esta pergunta para continuar.";
  }

  if (!value) {
    return null;
  }

  if (question.type === "single_choice" && !question.options.includes(value)) {
    return "Escolha uma das opções para continuar.";
  }

  if (question.type === "rating") {
    const rating = Number(value);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return "Escolha uma nota de 1 a 5 para continuar.";
    }
  }

  if (question.type === "rating_10") {
    const rating = Number(value);
    if (!Number.isInteger(rating) || rating < 0 || rating > 10) {
      return "Escolha uma nota de 0 a 10 para continuar.";
    }
  }

  if (question.type === "email" && !isValidEmail(value)) {
    return "Informe um e-mail válido ou deixe o campo em branco.";
  }

  if (question.type === "phone") {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 11) {
      return "Informe um telefone válido com DDD ou deixe o campo em branco.";
    }
  }

  if (question.type === "number" && !Number.isFinite(Number(value))) {
    return "Informe um número válido para continuar.";
  }

  return null;
}

export function validatePublicSurveyAnswers(
  questions: SurveyQuestion[],
  values: PublicSurveyFormValues,
): { answers: Record<string, DynamicResponseValue>; error: string | null; errorQuestionId: string | null } {
  const answers: Record<string, DynamicResponseValue> = {};

  for (const question of questions) {
    const value = (values[question.id] ?? "").trim();
    const error = validatePublicSurveyQuestion(question, value);

    if (error) {
      return {
        answers,
        error: question.required && !value
          ? `Responda a pergunta obrigatória: ${question.title}.`
          : error,
        errorQuestionId: question.id,
      };
    }

    if (!value) {
      continue;
    }

    if (question.type === "rating" || question.type === "rating_10" || question.type === "number") {
      answers[question.id] = Number(value);
      continue;
    }

    if (question.type === "phone") {
      answers[question.id] = value.replace(/\D/g, "");
      continue;
    }

    answers[question.id] = value;
  }

  return { answers, error: null, errorQuestionId: null };
}

function isValidEmail(value: string): boolean {
  const email = value.trim();

  if (email.length > 254) {
    return false;
  }

  // Validação de formato básico e seguro, sem verificar existência do domínio.
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
