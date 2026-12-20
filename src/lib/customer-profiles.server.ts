import { acceptanceRate, buildCustomerProfileList } from "@/lib/customer-profiles";
import { createClient } from "@/lib/supabase/server";
import type { CustomerProfile, CustomerProfileConsent, CustomerProfileListItem } from "@/types/customer-profile";

export async function getCustomerProfiles(companyId: string): Promise<{
  profiles: CustomerProfileListItem[];
  acceptance: number | null;
  responses30d: number;
  error: string | null;
}> {
  const supabase = createClient();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const profilesRes = await supabase.from("customer_profiles").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
  if (profilesRes.error) {
    return { profiles: [], acceptance: null, responses30d: 0, error: "Perfis ainda não estão ativos neste ambiente. A migration 018 precisa ser revisada e aplicada separadamente." };
  }
  const profiles = (profilesRes.data ?? []) as CustomerProfile[];
  const ids = profiles.map((p) => p.id);
  const [consentsRes, linksRes, surveysRes] = await Promise.all([
    ids.length ? supabase.from("customer_profile_consents").select("*").eq("company_id", companyId).in("profile_id", ids) : Promise.resolve({ data: [], error: null }),
    ids.length ? supabase.from("customer_profile_responses").select("profile_id,response_id,created_at").eq("company_id", companyId).in("profile_id", ids) : Promise.resolve({ data: [], error: null }),
    supabase.from("surveys").select("id").eq("company_id", companyId),
  ]);
  const links = (linksRes.data ?? []) as Array<{ profile_id: string; response_id: string; created_at: string }>;
  const responseIds = links.map((l) => l.response_id);
  const claimsRes = responseIds.length
    ? await supabase.from("campaign_claims").select("response_id,status").eq("company_id", companyId).in("response_id", responseIds)
    : { data: [], error: null };
  const surveyIds = ((surveysRes.data ?? []) as Array<{ id: string }>).map((s) => s.id);
  const responsesRes = surveyIds.length
    ? await supabase.from("responses").select("id", { count: "exact", head: true }).in("survey_id", surveyIds).gte("created_at", since)
    : { count: 0, error: null };
  const profiles30d = profiles.filter((p) => p.created_at >= since).length;
  const responses30d = responsesRes.count ?? 0;
  return {
    profiles: buildCustomerProfileList({
      profiles,
      consents: (consentsRes.data ?? []) as CustomerProfileConsent[],
      links,
      claims: (claimsRes.data ?? []) as Array<{ response_id: string | null; status: string }>,
    }),
    acceptance: acceptanceRate(profiles30d, responses30d),
    responses30d,
    error: null,
  };
}
