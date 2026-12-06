import { requireAdminUser } from "@/lib/auth/session";
import { getSupportRequests } from "@/repositories/firebase/dashboard-repository";
import { DashboardList } from "@/components/dashboard/workspace-dashboard";
export default async function SupportPage() {
  const user = await requireAdminUser("crm:write");
  const requests = await getSupportRequests(user);
  return (
    <DashboardList
      heading="h1"
      title="Client support"
      subtitle="Open client requests"
      rows={requests}
      empty="No open client requests."
    />
  );
}
