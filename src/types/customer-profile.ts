export const consentPurposes = ["coupon", "surveys", "offers"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];
export type CustomerConsents = Record<ConsentPurpose, boolean>;

export type CustomerProfile = {
  id: string;
  company_id: string;
  name: string | null;
  whatsapp_normalized: string | null;
  email_normalized: string | null;
  source: string;
  first_survey_id: string | null;
  opt_out_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CustomerProfileConsent = {
  id: string;
  profile_id: string;
  company_id: string;
  purpose: ConsentPurpose;
  granted: boolean;
  consent_text: string;
  source: string;
  created_at: string;
};

export type CustomerProfileListItem = CustomerProfile & {
  consents: CustomerConsents;
  lastResponseAt: string | null;
  responsesCount: number;
  couponsCount: number;
};
