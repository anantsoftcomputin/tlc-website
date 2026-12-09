import { notFound } from "next/navigation";
import Link from "next/link";
import { FieldPath } from "firebase-admin/firestore";
import { hasPermission } from "@tlc/shared";
import { requireAdminUser } from "@/lib/auth/session";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { ExperienceOperations } from "@/components/admin/experience-operations";
import "../workspace.css";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ after?: string; tab?: string }>;
}) {
  if (process.env.TLC_EXPERIENCE_CATALOGUE !== "true") notFound();
  const actor = await requireAdminUser("content:read"),
    db = getAdminFirestore(),
    root = db.collection("orgs").doc(actor.orgId);
  const { after, tab = "research" } = await searchParams;
  const edit = hasPermission(actor.role, "content:write"),
    quote = hasPermission(actor.role, "quotes:write");
  if (
    (!edit && !quote) ||
    !["research", "reviews", "sessions", "hotels"].includes(tab) ||
    (!edit && tab !== "sessions" && tab !== "hotels") ||
    (!quote && tab === "hotels")
  )
    notFound();
  if (after && !/^[a-zA-Z0-9-]{1,96}$/.test(after)) notFound();
  const docs =
    tab === "research"
      ? db
          .collection("experienceResearchJobs")
          .where("orgId", "==", actor.orgId)
      : tab === "reviews"
        ? root
            .collection("experienceReviewQueue")
            .where("status", "==", "pending")
        : tab === "hotels"
          ? root.collection("hotelComparisons")
          : root.collection("experienceSessions");
  let query = docs.orderBy(FieldPath.documentId());
  if (after) query = query.startAfter(after);
  const page = (await query.limit(21).get()).docs;
  const rows = page.slice(0, 20).map((d) => ({ id: d.id, ...d.data() }));
  const submissions =
    tab === "hotels"
      ? (
          await root
            .collection("customerHotelOffers")
            .where("status", "==", "awaiting-verification")
            .limit(25)
            .get()
        ).docs.map((d) => ({ id: d.id, external: d.get("external") }))
      : [];
  return (
    <>
      <Link href="/admin/inventory/experiences">Travel experiences</Link>
      <h1>Experience operations</h1>
      <nav className="experience-filter">
        {(edit ? ["research", "reviews", "sessions"] : ["sessions"])
          .concat(quote ? ["hotels"] : [])
          .map((t) => (
            <Link
              aria-current={t === tab ? "page" : undefined}
              key={t}
              href={"?tab=" + t}
            >
              {
                {
                  research: "Research jobs",
                  reviews: "Review queue",
                  sessions: "Session rates",
                  hotels: "Hotel comparisons",
                }[t]
              }
            </Link>
          ))}
      </nav>
      <ExperienceOperations
        key={tab}
        tab={tab}
        rows={rows}
        submissions={submissions}
        manager={hasPermission(actor.role, "settings:manage")}
        edit={edit}
        quote={quote}
      />
      {page.length > 20 && (
        <Link href={"?tab=" + tab + "&after=" + rows[19].id}>Next page</Link>
      )}
    </>
  );
}
