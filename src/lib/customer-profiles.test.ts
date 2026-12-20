import { describe, expect, it } from "vitest";
import {
  acceptanceRate,
  buildCustomerProfileList,
  filterCustomerProfiles,
  manualInviteLinks,
  normalizeEmail,
  normalizeWhatsapp,
  validateCustomerProfileInput,
} from "./customer-profiles";

const profile = {
  id: "p1", company_id: "c1", name: "Ana", whatsapp_normalized: "5585999999999",
  email_normalized: "ana@example.com", source: "survey_completion", first_survey_id: "s1",
  opt_out_at: null, created_at: "2026-12-19T12:00:00Z", updated_at: "2026-12-19T12:00:00Z",
};

describe("customer profiles", () => {
  it("normalizes Brazilian whatsapp and email", () => {
    expect(normalizeWhatsapp("(85) 99999-9999")).toBe("5585999999999");
    expect(normalizeWhatsapp("+55 85 99999-9999")).toBe("5585999999999");
    expect(normalizeWhatsapp("123")).toBeNull();
    expect(normalizeEmail(" ANA@Example.COM ")).toBe("ana@example.com");
  });
  it("requires contact and at least one separate consent", () => {
    expect(validateCustomerProfileInput({ name: "Ana", whatsapp: "", email: "", consents: { coupon: true, surveys: false, offers: false } }).error).toMatch(/WhatsApp ou e-mail/);
    expect(validateCustomerProfileInput({ name: "Ana", whatsapp: "85999999999", email: "", consents: { coupon: false, surveys: false, offers: false } }).error).toMatch(/permissão/);
    expect(validateCustomerProfileInput({ name: "Ana", whatsapp: "85999999999", email: "", consents: { coupon: false, surveys: true, offers: false } }).error).toBeNull();
  });
  it("aggregates latest consent, responses and coupons", () => {
    const list = buildCustomerProfileList({
      profiles: [profile],
      consents: [
        { id: "1", profile_id: "p1", company_id: "c1", purpose: "surveys", granted: true, consent_text: "v1", source: "survey_completion", created_at: "2026-12-19T12:00:00Z" },
        { id: "2", profile_id: "p1", company_id: "c1", purpose: "surveys", granted: false, consent_text: "v1", source: "owner_opt_out", created_at: "2026-12-19T13:00:00Z" },
      ],
      links: [{ profile_id: "p1", response_id: "r1", created_at: "2026-12-19T12:00:00Z" }],
      claims: [{ response_id: "r1", status: "issued" }],
    });
    expect(list[0].consents.surveys).toBe(false);
    expect(list[0].couponsCount).toBe(1);
    expect(filterCustomerProfiles(list, "ana@")).toHaveLength(1);
    expect(manualInviteLinks(list[0], "https://example.com/s")).toEqual({ whatsapp: null, email: null });
  });
  it("builds manual invite only with survey consent and computes acceptance", () => {
    const list = buildCustomerProfileList({ profiles: [profile], consents: [{ id: "1", profile_id: "p1", company_id: "c1", purpose: "surveys", granted: true, consent_text: "v1", source: "survey_completion", created_at: "2026-12-19T12:00:00Z" }], links: [], claims: [] });
    expect(manualInviteLinks(list[0], "https://example.com/s").whatsapp).toContain("wa.me/5585999999999");
    expect(acceptanceRate(3, 12)).toBe(25);
    expect(acceptanceRate(1, 0)).toBeNull();
  });
});
