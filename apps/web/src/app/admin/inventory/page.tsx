import Link from "next/link";
import type { Metadata } from "next";
import { InventorySearch } from "@/components/admin/inventory-search";
import { requireAdminUser } from "@/lib/auth/session";
import { isManagerRole } from "@tlc/shared";
import { notFound } from "next/navigation";
import { FirestoreLeadRepository } from "@/repositories/firebase/firestore-lead-repository";
import { VacationShortlistPanel } from "@/components/admin/vacation-shortlist-panel";

export const metadata: Metadata = { title: "Live inventory" };

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ leadId?: string; stop?: string }>;
}) {
  const user = await requireAdminUser("quotes:write");
  const { leadId, stop } = await searchParams;
  const detail = leadId
    ? await new FirestoreLeadRepository(user.orgId, {
        uid: user.uid,
        canViewAll: isManagerRole(user.role),
      }).getLead(leadId)
    : null;
  if (leadId && !detail) notFound();
  const shortlist =
    detail?.lead.requirement.vacationShortlists?.find(
      (item) => item.brief.destinationSlug === stop,
    ) || detail?.lead.requirement.vacationShortlist;
  return (
    <>
    {process.env.TLC_EXPERIENCE_CATALOGUE === "true" && <Link href="/admin/inventory/experiences">Travel experiences</Link>}
      {shortlist && (
        <VacationShortlistPanel
          canQuote={true}
          shortlist={shortlist}
          leadId={leadId!}
        />
      )}
      <InventorySearch initialBrief={shortlist?.brief} initialLeadId={leadId} />
    </>
  );
}
