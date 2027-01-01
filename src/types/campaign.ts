export const campaignStatuses = ["draft", "active", "paused", "archived"] as const;

export type CampaignStatus = (typeof campaignStatuses)[number];

export const campaignTypes = ["reward_on_response"] as const;

export type CampaignType = (typeof campaignTypes)[number];

export const identityRequirements = ["none", "email", "phone"] as const;

export type IdentityRequirement = (typeof identityRequirements)[number];

export const contactCaptureModes = ["phone", "email", "both"] as const;

export type ContactCaptureMode = (typeof contactCaptureModes)[number];

export const campaignRewardTypes = ["percentage", "fixed_amount", "gift", "custom"] as const;

export type CampaignRewardType = (typeof campaignRewardTypes)[number];

export const campaignCodeModes = ["unique", "fixed"] as const;

export type CampaignCodeMode = (typeof campaignCodeModes)[number];

export const campaignClaimStatuses = ["pending_contact", "issued", "redeemed", "voided"] as const;

export type CampaignClaimStatus = (typeof campaignClaimStatuses)[number];

export type Campaign = {
  id: string;
  company_id: string;
  survey_id: string | null;
  name: string;
  description: string | null;
  status: CampaignStatus;
  campaign_type: CampaignType;
  starts_at: string | null;
  ends_at: string | null;
  max_claims_total: number | null;
  identity_requirement: IdentityRequirement;
  contact_capture_mode: ContactCaptureMode;
  coupon_requires_contact: boolean;
  claim_validity_days: number | null;
  completion_message: string | null;
  created_at: string;
  updated_at: string;
};

export type CampaignWithSurvey = Campaign & {
  survey_title: string | null;
  linked_survey_id?: string | null;
  reward?: CampaignReward | null;
  claims_count?: number;
  pending_claims_count?: number;
};

export type CampaignDisplayStatus = CampaignStatus | "expired";

export type SanitizedCampaignClaimView = {
  id: string;
  campaign_id: string;
  survey_id: string | null;
  survey_title: string | null;
  code: string | null;
  status: CampaignClaimStatus;
  issued_at: string;
  reserved_at?: string | null;
  pending_expires_at?: string | null;
  expires_at: string | null;
  redeemed_at: string | null;
  identity_label: string;
  reward_title: string | null;
};

export type CampaignSurvey = {
  campaign_id: string;
  survey_id: string;
  created_at: string;
};

export type CampaignReward = {
  id: string;
  campaign_id: string;
  type: CampaignRewardType;
  title: string | null;
  description: string | null;
  value: number | null;
  code_mode: CampaignCodeMode;
  fixed_code: string | null;
  instructions: string | null;
  terms: string | null;
  created_at: string;
  updated_at: string;
};

export type CampaignClaim = {
  id: string;
  company_id: string;
  campaign_id: string;
  reward_id: string | null;
  survey_id: string | null;
  response_id: string | null;
  code: string | null;
  claim_token: string | null;
  claim_token_hash?: string | null;
  contact_capture_mode?: ContactCaptureMode | null;
  coupon_requires_contact?: boolean | null;
  identity_requirement?: IdentityRequirement | null;
  customer_profile_id?: string | null;
  reserved_at?: string | null;
  pending_expires_at?: string | null;
  finalized_at?: string | null;
  status: CampaignClaimStatus;
  issued_at: string;
  expires_at: string | null;
  redeemed_at: string | null;
  redeemed_by: string | null;
  identity_hash: string | null;
  device_hash: string | null;
  reward_snapshot: Record<string, unknown> | null;
  submission_key: string | null;
  created_at: string;
};

export const campaignStatusLabels: Record<CampaignStatus, string> = {
  draft: "Rascunho",
  active: "Ativa",
  paused: "Pausada",
  archived: "Arquivada",
};

export const campaignDisplayStatusLabels: Record<CampaignDisplayStatus, string> = {
  draft: "Rascunho",
  active: "Ativa",
  paused: "Pausada",
  archived: "Arquivada",
  expired: "Expirada",
};

export const identityRequirementDescriptions: Record<IdentityRequirement, string> = {
  none: "Nenhuma — qualquer resposta válida na pesquisa ativa poderá receber a recompensa.",
  email: "E-mail — cada e-mail informado no pop-up poderá receber a recompensa uma única vez. Exige contato.",
  phone: "Telefone — cada telefone informado no pop-up poderá receber a recompensa uma única vez. Exige contato.",
};

export const contactCaptureModeLabels: Record<ContactCaptureMode, string> = {
  phone: "Pedir telefone",
  email: "Pedir e-mail",
  both: "Pedir telefone e e-mail",
};

export const contactCaptureModeDescriptions: Record<ContactCaptureMode, string> = {
  phone: "Ao fim da pesquisa, o pop-up pede nome opcional e telefone/WhatsApp.",
  email: "Ao fim da pesquisa, o pop-up pede nome opcional e e-mail.",
  both: "Ao fim da pesquisa, o pop-up pede nome opcional, telefone/WhatsApp e e-mail.",
};

export function contactCaptureModeSummary(
  mode: ContactCaptureMode | null | undefined,
  requiresContact: boolean | null | undefined,
): string {
  const contact =
    mode === "email" ? "e-mail" : mode === "both" ? "telefone e e-mail" : "telefone";
  return requiresContact
    ? `Exige ${contact} para liberar o cupom`
    : `Pede ${contact}, mas libera o cupom sem cadastro`;
}

export const campaignTypeLabels: Record<CampaignType, string> = {
  reward_on_response: "Recompensa por resposta",
};

export const identityRequirementLabels: Record<IdentityRequirement, string> = {
  none: "Nenhuma",
  email: "E-mail",
  phone: "Telefone",
};

export const campaignRewardTypeLabels: Record<CampaignRewardType, string> = {
  percentage: "Percentual",
  fixed_amount: "Valor fixo",
  gift: "Brinde",
  custom: "Personalizado",
};

export const campaignCodeModeLabels: Record<CampaignCodeMode, string> = {
  unique: "Único",
  fixed: "Fixo",
};

export const campaignClaimStatusLabels: Record<CampaignClaimStatus, string> = {
  pending_contact: "Aguardando contato",
  issued: "Emitida",
  redeemed: "Resgatada",
  voided: "Anulada",
};

export type PublicRewardConfig = {
  rewardAvailable: boolean;
  contactCaptureMode: ContactCaptureMode;
  couponRequiresContact: boolean;
  rewardTitle: string | null;
  rewardDescription: string | null;
};
