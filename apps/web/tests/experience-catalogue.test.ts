import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  experienceDetail,
  listExperiences,
  mutateExperience,
} from "../src/repositories/firebase/experience-catalogue";

if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ""))
  throw new Error("Local Firestore emulator required.");
const app = initializeApp({ projectId: "demo-tlc-rules" }, "experience-test");
const db = getFirestore(app);
const editor = {
  role: "content_editor" as const,
  orgId: "pilot-" + randomUUID(),
  uid: "editor",
};
const other = { ...editor, orgId: "other-" + randomUUID() };
const id = "family-walk";
const data = {
  name: "Synthetic walk",
  country: "Thailand",
  locality: "Bangkok",
  description: "Emulator fixture",
  destinationSlug: "thailand",
  category: "Nature",
  status: "draft",
};
const save = { action: "save", revision: 0, id, data };
afterAll(() => deleteApp(app));
describe("catalogue editor workflow", () => {
  it("isolates permissions and tenants, preserves revisions and protects draft dependencies", async () => {
    await expect(
      mutateExperience(db, { ...editor, role: "customer" }, save),
    ).rejects.toMatchObject({ status: 403 });
    await mutateExperience(db, editor, save);
    expect(await experienceDetail(db, other, id)).toBeNull();
    await expect(
      mutateExperience(db, other, { ...save, revision: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    const attempts = await Promise.allSettled(
      [1, 2].map(() => mutateExperience(db, editor, { ...save, revision: 1 })),
    );
    expect(attempts.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(
      (await listExperiences(db, editor, undefined, "thailand", "draft"))
        .records,
    ).toHaveLength(1);
    await expect(
      mutateExperience(db, editor, {
        ...save,
        revision: 2,
        data: { ...data, status: "published" },
      }),
    ).rejects.toMatchObject({ status: 422 });
    await mutateExperience(db, editor, {
      action: "saveProduct",
      id,
      productId: "morning",
      revision: 0,
      data: {
        name: "Morning walk",
        supplierId: "fixture",
        supplierReference: "test",
        status: "draft",
        bookingConditions: "Enquiry only",
      },
    });
    await expect(
      mutateExperience(db, editor, { action: "deleteDraft", id, revision: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await experienceDetail(db, editor, id))?.products[0]?.id).toBe(
      "morning",
    );
    await mutateExperience(db, editor, {
      action: "deleteDraft",
      id,
      productId: "morning",
      revision: 1,
    });
    const evidence = [
      {
        provider: "Fixture",
        sourceUrl: "https://example.invalid/test",
        permissionReference: "test",
        method: "manual",
        rights: "tlc-original",
        retrievedAt: "2020-01-01T00:00:00Z",
        verifiedAt: "2020-01-02T00:00:00Z",
        reviewAt: "2099-01-01T00:00:00Z",
        fields: ["description"],
      },
    ];
    await mutateExperience(db, editor, {
      ...save,
      revision: 2,
      data: { ...data, status: "published", evidence },
    });
    await mutateExperience(db, editor, {
      ...save,
      revision: 3,
      data: { ...data, status: "archived" },
    });
    await mutateExperience(db, editor, { ...save, revision: 4 });
    await expect(
      mutateExperience(db, editor, { action: "deleteDraft", id, revision: 5 }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (
        await db
          .collection("auditLogs")
          .where("orgId", "==", editor.orgId)
          .get()
      ).size,
    ).toBe(7);
  });
});
