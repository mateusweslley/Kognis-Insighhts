import { NextResponse } from "next/server";
import { resolveDashboardPeriod } from "@/lib/dashboard-period";
import { loadCurrentDashboardKpiSourceData, toDashboardKpisInput } from "@/lib/dashboard-kpi-source.server";
import { calculateDashboardKpis } from "@/lib/metrics/dashboard-kpis";
import type { DashboardKpiSnapshot } from "@/lib/dashboard-kpi-snapshot";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  let period;
  try {
    period = resolveDashboardPeriod({ preset: url.searchParams.get("preset"), start: url.searchParams.get("start"), end: url.searchParams.get("end") });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Período inválido." }, { status: 400 });
  }
  const source = await loadCurrentDashboardKpiSourceData(new Date(), period);
  const snapshot: DashboardKpiSnapshot = {
    period,
    kpis: calculateDashboardKpis(toDashboardKpisInput(source, 30, period)),
    primaryQuestionConfigurationUnavailable: source.primaryQuestionConfiguration.status === "error",
  };
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
}
