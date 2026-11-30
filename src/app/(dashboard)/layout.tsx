import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appConfig } from "@/config/app";
import { getFiscalYear } from "@/lib/datetime/fiscal-year";
import { getPublicSettings, getStringSetting } from "@/services/settings/settings-service";
import { AppShell } from "@/components/layout/AppShell";
import { getSessionAccess } from "@/modules/identity/session";
import { countUnread } from "@/modules/notification/query-service";

// The shell renders live organization settings and the current Thai fiscal
// year, so it must be evaluated per request rather than at build time.
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const access = await getSessionAccess();

  if (!access) {
    redirect("/login");
  }

  const headerBag = await headers();
  const pathname = headerBag.get("x-pathname") ?? "";

  // Accounts created/reset by an administrator must choose a new password before
  // using the rest of the system.
  if (access.mustChangePassword && pathname !== "/profile") {
    redirect("/profile?mustChange=1");
  }

  const settings = await getPublicSettings();
  const orgName = getStringSetting(
    settings,
    "organization.name",
    `${appConfig.unitTh} ${appConfig.organizationTh}`,
  );
  const fiscalYear = getFiscalYear();

  return (
    <AppShell
      orgName={orgName}
      fiscalYearLabel={fiscalYear.label}
      version={appConfig.version}
      permissions={access.permissions}
      unreadCount={await countUnread(access.id)}
      user={{
        displayName: access.displayName,
        username: access.username,
        roleNames: access.roles.map((role) => role.name),
      }}
    >
      {children}
    </AppShell>
  );
}
