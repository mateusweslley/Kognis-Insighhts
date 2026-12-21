import { groupAlertsWithin24h, isLowRating, type AlertStatus } from "@/lib/low-rating-alerts";
import { normalizeResponses } from "@/lib/response-normalizer";
import { createClient } from "@/lib/supabase/server";
import type { SurveyResponse } from "@/types/response";
import type { SurveyQuestion } from "@/types/survey-question";

export type LowRatingAlert = {
  responseId: string;
  surveyId: string;
  surveyTitle: string;
  rating: number;
  reason: string | null;
  comment: string | null;
  respondentName: string | null;
  whatsapp: string | null;
  profileId: string | null;
  createdAt: string;
  status: AlertStatus;
  occurrences: number;
};

export async function getLowRatingAlerts(companyId: string): Promise<{
  alerts: LowRatingAlert[];
  statusPersistenceAvailable: boolean;
  error: string | null;
}> {
  const supabase = createClient();
  const surveysRes = await supabase
    .from("surveys")
    .select("id,title")
    .eq("company_id", companyId)
    .not("title", "ilike", "[DEMO]%");
  if (surveysRes.error) return { alerts: [], statusPersistenceAvailable: false, error: "Não foi possível carregar os alertas." };
  const surveys = (surveysRes.data ?? []) as { id: string; title: string }[];
  if (!surveys.length) return { alerts: [], statusPersistenceAvailable: true, error: null };
  const surveyIds = surveys.map((s) => s.id);
  const [questionsRes, responsesRes] = await Promise.all([
    supabase.from("survey_questions").select("*").in("survey_id", surveyIds),
    supabase.from("responses").select("*").in("survey_id", surveyIds).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (responsesRes.error) return { alerts: [], statusPersistenceAvailable: false, error: "Não foi possível carregar os alertas." };
  const questions = (questionsRes.data ?? []) as SurveyQuestion[];
  const responses = (responsesRes.data ?? []) as SurveyResponse[];
  const normalized = normalizeResponses(responses, questions);
  const titleBySurvey = new Map(surveys.map((s) => [s.id, s.title]));

  const raw = normalized.flatMap((response) => {
    const ratingField = response.fields.find((f) => f.type === "rating");
    const rating = typeof ratingField?.value === "number" ? ratingField.value : null;
    if (!isLowRating(rating)) return [];
    const text = (label: string) => {
      const field = response.fields.find((f) => f.label.toLowerCase().includes(label));
      return typeof field?.value === "string" && field.value.trim() ? field.value : null;
    };
    const name = text("nome");
    const whatsapp = text("whatsapp") ?? text("telefone");
    return [{
      responseId: response.id,
      surveyId: response.surveyId,
      surveyTitle: titleBySurvey.get(response.surveyId) ?? "Pesquisa",
      rating: rating as number,
      reason: text("pesou") ?? text("motivo"),
      comment: text("contar") ?? text("coment"),
      respondentName: name,
      whatsapp,
      profileId: null as string | null,
      createdAt: response.createdAt,
      status: "novo" as AlertStatus,
      personKey: (whatsapp ?? name)?.toLowerCase() ?? null,
    }];
  });

  // Cliente vinculado (perfil consentido) por resposta.
  if (raw.length) {
    const linksRes = await supabase
      .from("customer_profile_responses")
      .select("profile_id,response_id")
      .eq("company_id", companyId)
      .in("response_id", raw.map((a) => a.responseId));
    const profileByResponse = new Map(
      ((linksRes.data ?? []) as { profile_id: string; response_id: string }[]).map((l) => [l.response_id, l.profile_id]),
    );
    const profileIds = Array.from(new Set(profileByResponse.values()));
    const profilesRes = profileIds.length
      ? await supabase.from("customer_profiles").select("id,name,whatsapp_normalized").in("id", profileIds)
      : { data: [] };
    const profileById = new Map(
      ((profilesRes.data ?? []) as { id: string; name: string | null; whatsapp_normalized: string | null }[]).map((p) => [p.id, p]),
    );
    for (const alert of raw) {
      alert.profileId = profileByResponse.get(alert.responseId) ?? null;
      const profile = alert.profileId ? profileById.get(alert.profileId) : undefined;
      if (profile) {
        alert.respondentName = alert.respondentName ?? profile.name;
        alert.whatsapp = alert.whatsapp ?? profile.whatsapp_normalized;
      }
    }
  }

  // Status persistido (migration 023; sem ela, lista funciona e status fica "novo").
  let statusPersistenceAvailable = true;
  const statusRes = await supabase
    .from("response_alerts")
    .select("response_id,status")
    .eq("company_id", companyId);
  if (statusRes.error) statusPersistenceAvailable = false;
  else {
    const statusByResponse = new Map(
      ((statusRes.data ?? []) as { response_id: string; status: AlertStatus }[]).map((r) => [r.response_id, r.status]),
    );
    for (const alert of raw) alert.status = statusByResponse.get(alert.responseId) ?? "novo";
  }

  const alerts = groupAlertsWithin24h(raw).map(({ personKey: _personKey, ...alert }) => alert);
  return { alerts, statusPersistenceAvailable, error: null };
}
