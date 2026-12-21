import { LowRatingAlertsPanel } from "@/components/alerts/low-rating-alerts-panel";
import { AppShell } from "@/components/layout/app-shell";
import { PageContainer } from "@/components/layout/page-container";
import { requireCurrentCompany } from "@/lib/company";
import { getLowRatingAlerts } from "@/lib/low-rating-alerts.server";

export default async function AlertasPage() {
  const company = await requireCurrentCompany();
  const { alerts, statusPersistenceAvailable, error } = await getLowRatingAlerts(company.id);
  return (
    <AppShell>
      <PageContainer size="wide">
        <LowRatingAlertsPanel
          initialAlerts={alerts}
          companyName={company.name}
          statusPersistenceAvailable={statusPersistenceAvailable}
          error={error}
        />
      </PageContainer>
    </AppShell>
  );
}
