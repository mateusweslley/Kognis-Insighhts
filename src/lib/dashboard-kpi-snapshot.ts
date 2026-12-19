import type { DashboardPeriodRange } from "@/lib/dashboard-period";
import type { DashboardKpis } from "@/lib/metrics/dashboard-kpis";

export type DashboardKpiSnapshot = {
  period: DashboardPeriodRange;
  kpis: DashboardKpis;
  primaryQuestionConfigurationUnavailable: boolean;
};
