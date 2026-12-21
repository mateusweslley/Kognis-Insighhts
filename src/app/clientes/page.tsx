import { headers } from "next/headers";
import { CustomerManager } from "@/components/customers/customer-manager";
import { AppShell } from "@/components/layout/app-shell";
import { PageContainer } from "@/components/layout/page-container";
import { requireCurrentCompany } from "@/lib/company";
import { getCustomerProfiles } from "@/lib/customer-profiles.server";
import { getCompanySurveys } from "@/lib/surveys";

export default async function ClientesPage({ searchParams }: { searchParams: { perfil?: string } }) {
  const company = await requireCurrentCompany();
  const [result, surveysResult] = await Promise.all([
    getCustomerProfiles(company.id),
    getCompanySurveys(company.id),
  ]);
  const activeSurvey = surveysResult.surveys.find((survey) => survey.status === "active");
  const host = headers().get("host");
  const protocol = host?.startsWith("localhost") ? "http" : "https";
  const surveyUrl = activeSurvey && host ? `${protocol}://${host}/participar/${activeSurvey.id}` : null;
  return (
    <AppShell>
      <PageContainer size="wide">
        <CustomerManager
          initialProfiles={result.profiles}
          acceptance={result.acceptance}
          responses30d={result.responses30d}
          surveyUrl={surveyUrl}
          initialError={result.error}
          highlightedProfileId={searchParams.perfil ?? null}
        />
      </PageContainer>
    </AppShell>
  );
}
