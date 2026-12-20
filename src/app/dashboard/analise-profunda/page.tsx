import { DeepAnalysisPanel } from "@/components/dashboard/deep-analysis-panel";
import { AppShell } from "@/components/layout/app-shell";
import { PageContainer } from "@/components/layout/page-container";
import { requireCurrentCompany } from "@/lib/company";

export default async function DeepAnalysisPage({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireCurrentCompany();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (typeof value === "string") params.set(key, value);
  }
  return (
    <AppShell>
      <PageContainer size="wide">
        <DeepAnalysisPanel initialQuery={params.toString()} />
      </PageContainer>
    </AppShell>
  );
}
