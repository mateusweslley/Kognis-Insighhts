import type { ContactCaptureMode, PublicRewardConfig } from "@/types/campaign";
import {
  campaignCodeModes,
  campaignRewardTypes,
  campaignClaimStatuses,
  campaignStatuses,
  campaignTypes,
  contactCaptureModes,
  identityRequirements,
} from "@/types/campaign";

export function isValidCampaignStatus(status: string) {
  return campaignStatuses.includes(status as (typeof campaignStatuses)[number]);
}

export function isValidCampaignType(type: string) {
  return campaignTypes.includes(type as (typeof campaignTypes)[number]);
}

export function isValidIdentityRequirement(requirement: string) {
  return identityRequirements.includes(
    requirement as (typeof identityRequirements)[number],
  );
}

export function isValidContactCaptureMode(mode: string) {
  return contactCaptureModes.includes(mode as (typeof contactCaptureModes)[number]);
}

export function validateContactCaptureCombination(input: {
  identityRequirement: string;
  contactCaptureMode: string;
  couponRequiresContact: boolean;
}): string | null {
  if (!isValidContactCaptureMode(input.contactCaptureMode)) {
    return "Escolha quais contatos o pop-up deve pedir (telefone, e-mail ou os dois).";
  }
  if (input.identityRequirement === "email") {
    if (!input.couponRequiresContact) {
      return "Se a identidade por e-mail é obrigatória, o cupom precisa exigir contato.";
    }
    if (input.contactCaptureMode === "phone") {
      return "A identidade é por e-mail, então o pop-up precisa pedir e-mail.";
    }
  }
  if (input.identityRequirement === "phone") {
    if (!input.couponRequiresContact) {
      return "Se a identidade por telefone é obrigatória, o cupom precisa exigir contato.";
    }
    if (input.contactCaptureMode === "email") {
      return "A identidade é por telefone, então o pop-up precisa pedir telefone.";
    }
  }
  return null;
}

export function isValidCampaignRewardType(type: string) {
  return campaignRewardTypes.includes(type as (typeof campaignRewardTypes)[number]);
}

export function isValidCampaignCodeMode(mode: string) {
  return campaignCodeModes.includes(mode as (typeof campaignCodeModes)[number]);
}

export function isValidCampaignClaimStatus(status: string) {
  return campaignClaimStatuses.includes(status as (typeof campaignClaimStatuses)[number]);
}

/**
 * A expiração de uma campanha é derivada de ends_at (nunca persistida como
 * status "expired"). Retorna true quando a data de término já passou.
 */
export function isCampaignExpired(
  campaign: { status: string; ends_at: string | null },
  now: Date = new Date(),
): boolean {
  if (campaign.status === "archived") {
    return false;
  }

  if (!campaign.ends_at) {
    return false;
  }

  const endsAt = new Date(campaign.ends_at);
  if (Number.isNaN(endsAt.getTime())) {
    return false;
  }

  return endsAt.getTime() <= now.getTime();
}

/**
 * Deriva o status efetivo de uma campanha para exibição: quando ela está
 * ativa/pausada mas terminou, exibe "Expirada". Não altera o valor persistido.
 */
export function deriveCampaignDisplayStatus(
  campaign: { status: string; ends_at: string | null },
  now: Date = new Date(),
): "draft" | "active" | "paused" | "archived" | "expired" {
  if (isCampaignExpired(campaign, now) && campaign.status !== "draft") {
    return "expired";
  }
  return campaign.status as "draft" | "active" | "paused" | "archived";
}

/**
 * Determina se uma claim emitida já expirou, com base em expires_at.
 */
export function isClaimExpired(
  claim: { status: string; expires_at: string | null },
  now: Date = new Date(),
): boolean {
  if (claim.status !== "issued" || !claim.expires_at) {
    return false;
  }

  const expiresAt = new Date(claim.expires_at);
  if (Number.isNaN(expiresAt.getTime())) {
    return false;
  }

  return expiresAt.getTime() <= now.getTime();
}


export function normalizePublicRewardConfig(raw: unknown): PublicRewardConfig | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.reward_available !== true) return null;
  const mode =
    typeof record.contact_capture_mode === "string" &&
    isValidContactCaptureMode(record.contact_capture_mode)
      ? (record.contact_capture_mode as ContactCaptureMode)
      : "phone";
  return {
    rewardAvailable: true,
    contactCaptureMode: mode,
    couponRequiresContact: record.coupon_requires_contact === true,
    rewardTitle:
      typeof record.reward_title === "string" && record.reward_title.trim()
        ? record.reward_title.trim()
        : null,
    rewardDescription:
      typeof record.reward_description === "string" && record.reward_description.trim()
        ? record.reward_description.trim()
        : null,
  };
}

export function publicRewardRuleText(config: PublicRewardConfig | null | undefined): string | null {
  if (!config?.rewardAvailable) return null;
  const contact =
    config.contactCaptureMode === "email"
      ? "seu e-mail"
      : config.contactCaptureMode === "both"
        ? "seu telefone e e-mail"
        : "seu telefone";
  return config.couponRequiresContact
    ? `Ao terminar, pediremos ${contact} para liberar seu cupom. Sua avaliação será registrada mesmo se você não deixar contato.`
    : `Ao terminar, você poderá deixar ${contact} para receber seu cupom. Se preferir não deixar, o cupom será liberado do mesmo jeito.`;
}
