export const COUPON_LIMIT_PRESETS = [50, 100, 200, 500, 1000] as const;
export const DEFAULT_COUPON_LIMIT = 200;
export const COUPON_LIMIT_WARNING_PERCENT = 80;
export const COUPON_LIMIT_REACHED_MESSAGE =
  "Obrigado! Sua resposta foi registrada. Os cupons desta campanha já acabaram, mas sua opinião chegou para a equipe.";

export type CouponLimitState = "unlimited" | "ok" | "warning" | "exhausted";

export type CouponLimitUsage = {
  issued: number;
  limit: number | null;
  remaining: number | null;
  percentUsed: number | null;
  state: CouponLimitState;
  label: string;
  message: string;
};

function normalizeIssued(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function getCouponLimitUsage(
  issuedInput: number,
  limit: number | null | undefined,
): CouponLimitUsage {
  const issued = normalizeIssued(issuedInput);

  if (typeof limit !== "number" || !Number.isInteger(limit) || limit <= 0) {
    return {
      issued,
      limit: null,
      remaining: null,
      percentUsed: null,
      state: "unlimited",
      label: `${issued} emitidos · sem limite definido`,
      message:
        "Defina um limite para controlar quantos cupons esta campanha pode emitir.",
    };
  }

  const remaining = Math.max(0, limit - issued);
  const percentUsed = Math.min(100, Math.round((issued / limit) * 100));
  const state: CouponLimitState =
    issued >= limit
      ? "exhausted"
      : percentUsed >= COUPON_LIMIT_WARNING_PERCENT
        ? "warning"
        : "ok";

  const message =
    state === "exhausted"
      ? "Limite atingido: novas respostas continuam salvas, mas nenhum novo cupom será emitido. Aumente o limite para voltar a emitir."
      : state === "warning"
        ? `Atenção: ${percentUsed}% do limite já foi usado. Restam ${remaining} cupons.`
        : `${remaining} cupons restantes.`;

  return {
    issued,
    limit,
    remaining,
    percentUsed,
    state,
    label: `${issued} de ${limit} emitidos · ${remaining} restantes · ${percentUsed}% usado`,
    message,
  };
}

export function resolveCouponLimitForReward(
  limit: number | null,
  rewardEnabled: boolean,
): number | null {
  if (!rewardEnabled) return limit;
  return limit ?? DEFAULT_COUPON_LIMIT;
}

export function validateCouponLimitChange(params: {
  limit: number | null;
  issuedCount?: number | null;
  rewardEnabled: boolean;
}): string | null {
  const issued = normalizeIssued(params.issuedCount ?? 0);
  const limit = resolveCouponLimitForReward(params.limit, params.rewardEnabled);

  if (limit !== null && limit < issued) {
    return `O limite não pode ficar abaixo dos ${issued} cupons já emitidos. Mantenha pelo menos ${issued}, aumente o limite ou pause/arquive a campanha para encerrar novas emissões. Cupons já emitidos não são invalidados.`;
  }

  return null;
}
