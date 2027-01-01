import {
  consentPurposes,
  type ConsentPurpose,
  type CustomerConsents,
  type CustomerProfile,
  type CustomerProfileConsent,
  type CustomerProfileListItem,
} from "@/types/customer-profile";

export const CONSENT_TEXT_VERSION = "customer-profile-consent-v1";
export const CONSENT_LABELS: Record<ConsentPurpose, string> = {
  coupon: "Receber e acompanhar meu cupom",
  surveys: "Receber pesquisas futuras desta empresa",
  offers: "Receber ofertas e novidades desta empresa",
};

export function normalizeWhatsapp(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }
  return /^55\d{10,11}$/.test(digits) ? digits : null;
}

export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

export function validateCustomerProfileInput(input: {
  name: string;
  whatsapp: string;
  email: string;
  consents: CustomerConsents;
}): { error: string | null; whatsapp: string | null; email: string | null } {
  const whatsapp = input.whatsapp.trim() ? normalizeWhatsapp(input.whatsapp) : null;
  const email = input.email.trim() ? normalizeEmail(input.email) : null;
  const trimmedName = input.name.trim();
  if (trimmedName.length === 1) return { error: "Informe seu nome completo ou deixe em branco.", whatsapp, email };
  if (trimmedName.length > 120) return { error: "O nome informado é muito longo.", whatsapp, email };
  if (!input.whatsapp.trim() && !input.email.trim())
    return { error: "Informe WhatsApp ou e-mail.", whatsapp, email };
  if (input.whatsapp.trim() && !whatsapp)
    return { error: "Informe um WhatsApp válido com DDD.", whatsapp, email };
  if (input.email.trim() && !email)
    return { error: "Informe um e-mail válido.", whatsapp, email };
  if (!consentPurposes.some((purpose) => input.consents[purpose]))
    return { error: "Escolha pelo menos uma permissão ou toque em Agora não.", whatsapp, email };
  return { error: null, whatsapp, email };
}

export function currentConsents(consents: CustomerProfileConsent[]): CustomerConsents {
  const result: CustomerConsents = { coupon: false, surveys: false, offers: false };
  const seen = new Set<ConsentPurpose>();
  [...consents]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .forEach((consent) => {
      if (!seen.has(consent.purpose)) {
        result[consent.purpose] = consent.granted;
        seen.add(consent.purpose);
      }
    });
  return result;
}

export function buildCustomerProfileList(input: {
  profiles: CustomerProfile[];
  consents: CustomerProfileConsent[];
  links: Array<{ profile_id: string; response_id: string; created_at: string }>;
  claims: Array<{ response_id: string | null; status: string }>;
}): CustomerProfileListItem[] {
  const couponResponses = new Set(
    input.claims
      .filter((claim) => (claim.status === "issued" || claim.status === "redeemed") && claim.response_id)
      .map((claim) => claim.response_id as string),
  );
  return input.profiles
    .map((profile) => {
      const links = input.links.filter((link) => link.profile_id === profile.id);
      return {
        ...profile,
        consents: currentConsents(input.consents.filter((c) => c.profile_id === profile.id)),
        lastResponseAt: links.map((l) => l.created_at).sort().at(-1) ?? null,
        responsesCount: links.length,
        couponsCount: links.filter((link) => couponResponses.has(link.response_id)).length,
      };
    })
    .sort((a, b) => (b.lastResponseAt ?? b.created_at).localeCompare(a.lastResponseAt ?? a.created_at));
}

export function filterCustomerProfiles(
  profiles: CustomerProfileListItem[],
  query: string,
): CustomerProfileListItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return profiles;
  const digits = normalized.replace(/\D/g, "");
  return profiles.filter((profile) =>
    [profile.name ?? "Sem nome", profile.email_normalized ?? "", profile.source]
      .some((value) => value.toLowerCase().includes(normalized)) ||
    (digits.length > 2 && (profile.whatsapp_normalized ?? "").includes(digits)),
  );
}

export function acceptanceRate(profilesCreated: number, responses: number): number | null {
  if (responses <= 0) return null;
  return Math.min(100, Math.round((profilesCreated / responses) * 100));
}

export function manualInviteLinks(profile: CustomerProfileListItem, surveyUrl: string | null) {
  if (!surveyUrl || profile.opt_out_at || !profile.consents.surveys) {
    return { whatsapp: null, email: null };
  }
  const greetingName = profile.name?.trim() ? `, ${profile.name.trim()}` : "";
  const message = `Olá${greetingName}! Você autorizou receber pesquisas nossas. Pode responder em menos de 1 minuto? ${surveyUrl}`;
  return {
    whatsapp: profile.whatsapp_normalized
      ? `https://wa.me/${profile.whatsapp_normalized}?text=${encodeURIComponent(message)}`
      : null,
    email: profile.email_normalized
      ? `mailto:${profile.email_normalized}?subject=${encodeURIComponent("Sua opinião em 1 minuto")}&body=${encodeURIComponent(message)}`
      : null,
  };
}
