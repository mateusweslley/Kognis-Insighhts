import { describe, expect, it } from "vitest";

import {
  COUPON_LIMIT_PRESETS,
  DEFAULT_COUPON_LIMIT,
  getCouponLimitUsage,
  resolveCouponLimitForReward,
  validateCouponLimitChange,
} from "@/lib/campaign-coupon-limit";

describe("campaign-coupon-limit", () => {
  it("oferece presets úteis e padrão seguro de 200", () => {
    expect(COUPON_LIMIT_PRESETS).toEqual([50, 100, 200, 500, 1000]);
    expect(DEFAULT_COUPON_LIMIT).toBe(200);
    expect(resolveCouponLimitForReward(null, true)).toBe(200);
    expect(resolveCouponLimitForReward(null, false)).toBeNull();
    expect(resolveCouponLimitForReward(75, true)).toBe(75);
  });

  it("calcula emitidos, restantes e percentual", () => {
    expect(getCouponLimitUsage(28, 200)).toMatchObject({
      issued: 28,
      limit: 200,
      remaining: 172,
      percentUsed: 14,
      state: "ok",
    });
  });

  it("avisa em 80% e marca esgotado em 100%", () => {
    expect(getCouponLimitUsage(160, 200).state).toBe("warning");
    expect(getCouponLimitUsage(160, 200).message).toContain("80%");
    expect(getCouponLimitUsage(200, 200)).toMatchObject({
      remaining: 0,
      percentUsed: 100,
      state: "exhausted",
    });
    expect(getCouponLimitUsage(205, 200).percentUsed).toBe(100);
  });

  it("campanha legada sem limite aparece como ilimitada com orientação", () => {
    expect(getCouponLimitUsage(12, null).state).toBe("unlimited");
    expect(getCouponLimitUsage(12, null).message).toContain("Defina um limite");
  });

  it("permite aumentar e reduzir até o já emitido, mas bloqueia abaixo", () => {
    expect(
      validateCouponLimitChange({ limit: 500, issuedCount: 200, rewardEnabled: true }),
    ).toBeNull();
    expect(
      validateCouponLimitChange({ limit: 200, issuedCount: 200, rewardEnabled: true }),
    ).toBeNull();
    expect(
      validateCouponLimitChange({ limit: 199, issuedCount: 200, rewardEnabled: true }),
    ).toContain("não pode ficar abaixo");
  });
});
