import { describe, expect, it } from "vitest";

import {
  validatePublicSurveyAnswers,
  validatePublicSurveyQuestion,
} from "@/lib/public-survey-validation";
import type { SurveyQuestion } from "@/types/survey-question";

function question(partial: Partial<SurveyQuestion>): SurveyQuestion {
  return {
    id: "q1",
    survey_id: "s1",
    type: "rating",
    title: "Como foi?",
    description: null,
    required: true,
    position: 1,
    options: [],
    created_at: "",
    updated_at: "",
    ...partial,
  };
}

describe("validatePublicSurveyQuestion", () => {
  it("exige resposta em pergunta obrigatória", () => {
    expect(validatePublicSurveyQuestion(question({}), "")).toMatch(/Responda/);
  });

  it("aceita vazio em pergunta opcional", () => {
    expect(validatePublicSurveyQuestion(question({ required: false, type: "long_text" }), "")).toBeNull();
  });

  it("valida faixa da nota 1 a 5", () => {
    expect(validatePublicSurveyQuestion(question({}), "5")).toBeNull();
    expect(validatePublicSurveyQuestion(question({}), "6")).toMatch(/1 a 5/);
  });

  it("valida opção de escolha única", () => {
    const choice = question({ type: "single_choice", options: ["Sim", "Não"] });
    expect(validatePublicSurveyQuestion(choice, "Sim")).toBeNull();
    expect(validatePublicSurveyQuestion(choice, "Talvez")).toMatch(/opções/);
  });
});

describe("validatePublicSurveyAnswers", () => {
  it("monta o mesmo contrato de respostas do envio", () => {
    const questions = [
      question({ id: "nota", type: "rating" }),
      question({ id: "motivo", type: "single_choice", options: ["Comida"] }),
      question({ id: "comentario", type: "long_text", required: false }),
      question({ id: "nome", type: "full_name", required: false }),
    ];

    const result = validatePublicSurveyAnswers(questions, {
      nota: "4",
      motivo: "Comida",
      comentario: "",
      nome: "Ana",
    });

    expect(result.error).toBeNull();
    expect(result.answers).toEqual({ nota: 4, motivo: "Comida", nome: "Ana" });
  });

  it("aponta a pergunta com erro para voltar à etapa dela", () => {
    const questions = [
      question({ id: "nota", type: "rating" }),
      question({ id: "motivo", type: "single_choice", options: ["Comida"], title: "Motivo" }),
    ];

    const result = validatePublicSurveyAnswers(questions, { nota: "5", motivo: "" });

    expect(result.errorQuestionId).toBe("motivo");
    expect(result.error).toMatch(/Motivo/);
  });
});
