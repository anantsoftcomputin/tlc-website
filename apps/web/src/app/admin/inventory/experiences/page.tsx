import Link from "next/link";
import { notFound } from "next/navigation";
import { experienceKey, experienceStatus, hasPermission } from "@tlc/shared";
import { requireAdminUser } from "@/lib/auth/session";
import { getAdminFirestore } from "@/lib/firebase/admin";
import {
  experienceDetail,
  listExperiences,
} from "@/repositories/firebase/experience-catalogue";
import {
  ExperienceEditor,
  FamilyReview,
} from "@/components/admin/experience-editor";
import "./workspace.css";

const base = "/admin/inventory/experiences";
const href = (params: Record<string, string>) =>
  base + "?" + new URLSearchParams(params);
type Params = {
  id?: string;
  create?: string;
  after?: string;
  productAfter?: string;
  destination?: string;
  status?: string;
};
export default async function ExperienceWorkspace({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  if (process.env.TLC_EXPERIENCE_CATALOGUE !== "true") notFound();
  const user = await requireAdminUser("content:read");
  const edit = hasPermission(user.role, "content:write");
  const p = await searchParams;
  for (const key of [p.id, p.after, p.productAfter, p.destination])
    if (key && !experienceKey.safeParse(key).success) notFound();
  if (p.status && !experienceStatus.safeParse(p.status).success) notFound();
  if (p.create === "1") {
    if (!edit) notFound();
    return (
      <>
        <Link href={base}>All experiences</Link>
        <h1>New experience</h1>
        <ExperienceEditor />
      </>
    );
  }
  const db = getAdminFirestore();
  if (p.id) {
    const detail = await experienceDetail(db, user, p.id, p.productAfter);
    if (!detail) notFound();
    const { record, products, next } = detail;
    return (
      <>
        <Link href={base}>All experiences</Link>
        <h1>{record.name}</h1>
        {edit ? (
          <ExperienceEditor key={record.id + record.revision} record={record} />
        ) : (
          <p>
            {record.description} · {record.locality} · {record.status}
          </p>
        )}
        <FamilyReview record={record} />
        <section>
          <h2>Manual supplier products</h2>
          {products.map((p) => (
            <details key={p.id + p.revision}>
              <summary>
                {p.name} · {p.status}
              </summary>
              {edit && record.status !== "archived" ? (
                <ExperienceEditor record={p} parentId={record.id} />
              ) : (
                <p>{p.bookingConditions}</p>
              )}
            </details>
          ))}
          {next && (
            <Link href={href({ id: record.id, productAfter: next })}>
              More products
            </Link>
          )}
          {edit && record.status !== "archived" && (
            <details>
              <summary>Add supplier product</summary>
              <ExperienceEditor parentId={record.id} />
            </details>
          )}
        </section>
      </>
    );
  }
  const { records, next } = await listExperiences(
    db,
    user,
    p.after,
    p.destination,
    p.status,
  );
  return (
    <>
      <header className="admin-page-head">
        <div>
          <p className="eyebrow">Inventory</p>
          <h1>Travel experiences</h1>
        </div>
        {edit && (
          <Link className="btn" href={href({ create: "1" })}>
            New experience
          </Link>
        )}
      </header>
      {(edit || hasPermission(user.role,"quotes:write")) && <Link href={"/admin/inventory/experiences/operations?tab="+(edit?"research":"sessions")}>Research, review and session pricing</Link>}
      <form className="experience-filter">
        <label>
          Destination slug
          <input
            name="destination"
            defaultValue={p.destination}
            placeholder="thailand"
          />
        </label>
        <label>
          Status
          <select name="status" defaultValue={p.status}>
            <option value="">All statuses</option>
            {experienceStatus.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button>Filter</button>
      </form>
      <section className="cms-module-grid">
        {records.map((r) => (
          <Link key={r.id} href={href({ id: r.id })}>
            <h2>{r.name}</h2>
            <p>
              {r.locality} · {r.category}
            </p>
            <footer>{r.status}</footer>
          </Link>
        ))}
      </section>
      {!records.length && <p>No experiences match this view.</p>}
      {next && (
        <Link
          href={href({
            after: next,
            destination: p.destination || "",
            status: p.status || "",
          })}
        >
          Next page
        </Link>
      )}
    </>
  );
}
