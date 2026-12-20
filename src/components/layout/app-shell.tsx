import { AppShellClient } from "@/components/layout/app-shell-client";
import { requireCurrentCompany } from "@/lib/company";
import { getPlatformAdminEmail } from "@/lib/platform-admin.server";

type AppShellProps = {
  children: React.ReactNode;
};

export async function AppShell({ children }: AppShellProps) {
  const company = await requireCurrentCompany();
  const showPilotos = (await getPlatformAdminEmail()) !== null;

  return (
    <AppShellClient companyName={company.name} showPilotos={showPilotos}>
      {children}
    </AppShellClient>
  );
}
