import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import {
  experienceInputSchema,
  experienceKey,
  experienceProductSchema,
  experienceRecordSchema,
  hasPermission,
  orgIdSchema,
  productInputSchema,
  publicationIssue,
  type UserRole,
} from "@tlc/shared";

const target = z.object({
  id: experienceKey,
  revision: z.number().int().nonnegative(),
  productId: experienceKey.optional(),
});
export const experienceCommand = z.union([
  target
    .omit({ productId: true })
    .extend({ action: z.literal("save"), data: experienceInputSchema })
    .strict(),
  target
    .extend({
      action: z.literal("saveProduct"),
      productId: experienceKey,
      data: productInputSchema,
    })
    .strict(),
  target.extend({ action: z.literal("deleteDraft") }).strict(),
]);
type Actor = { uid: string; orgId: string; role: UserRole };
export class CatalogueError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
function collection(
  db: Firestore,
  actor: Actor,
  access: "content:read" | "content:write",
) {
  if (
    !orgIdSchema.safeParse(actor.orgId).success ||
    !hasPermission(actor.role, access)
  )
    throw new CatalogueError(403, "Catalogue permission required.");
  return db.collection("orgs").doc(actor.orgId).collection("travelExperiences");
}

export async function listExperiences(
  db: Firestore,
  actor: Actor,
  cursor?: string,
  destination?: string,
  status?: string,
) {
  let query = collection(db, actor, "content:read").orderBy(
    FieldPath.documentId(),
  );
  if (destination)
    query = query.where(
      "destinationSlug",
      "==",
      experienceKey.parse(destination),
    );
  if (status) query = query.where("status", "==", status);
  if (cursor) query = query.startAfter(experienceKey.parse(cursor));
  const docs = (await query.limit(26).get()).docs;
  const records = docs
    .slice(0, 25)
    .map((doc) => experienceRecordSchema.parse(doc.data()));
  return { records, next: docs.length > 25 ? records[24].id : null };
}
export async function experienceDetail(
  db: Firestore,
  actor: Actor,
  id: string,
  productCursor?: string,
) {
  const ref = collection(db, actor, "content:read").doc(
    experienceKey.parse(id),
  );
  const doc = await ref.get();
  if (!doc.exists) return null;
  let query = ref
    .collection("experienceProducts")
    .orderBy(FieldPath.documentId());
  if (productCursor)
    query = query.startAfter(experienceKey.parse(productCursor));
  const products = (await query.limit(26).get()).docs;
  return {
    record: experienceRecordSchema.parse(doc.data()),
    products: products
      .slice(0, 25)
      .map((p) => experienceProductSchema.parse(p.data())),
    next: products.length > 25 ? products[24].id : null,
  };
}

export async function mutateExperience(
  db: Firestore,
  actor: Actor,
  input: unknown,
) {
  const experiences = collection(db, actor, "content:write");
  const command = experienceCommand.parse(input);
  const parent = experiences.doc(command.id);
  const productId = "productId" in command && command.productId;
  const ref = productId
    ? parent.collection("experienceProducts").doc(productId)
    : parent;
  const audit = db.collection("auditLogs").doc();
  await db.runTransaction(async (tx) => {
    if (productId) {
      const parentDoc = await tx.get(parent);
      if (!parentDoc.exists || parentDoc.get("orgId") !== actor.orgId)
        throw new CatalogueError(404, "Experience not found.");
      if (parentDoc.get("status") === "archived")
        throw new CatalogueError(
          409,
          "Restore this experience before editing products.",
        );
    }
    const previous = (await tx.get(ref)).data();
    if (previous && previous.orgId !== actor.orgId)
      throw new CatalogueError(404, "Record not found.");
    if ((previous?.revision ?? 0) !== command.revision)
      throw new CatalogueError(
        409,
        "This record has changed. Reload before saving.",
      );
    const now = new Date();
    const ts = now.toISOString();
    if (command.action === "deleteDraft") {
      if (!previous || previous.status !== "draft" || previous.everPublished)
        throw new CatalogueError(
          409,
          "Only unused, unpublished drafts can be deleted.",
        );
      if (
        !productId &&
        !(await tx.get(parent.collection("experienceProducts").limit(1))).empty
      )
        throw new CatalogueError(
          409,
          "Remove draft products or archive this experience.",
        );
      tx.delete(ref);
    } else {
      const issue = publicationIssue(command.data, now.getTime());
      if (issue) throw new CatalogueError(422, issue);
      if ("media" in command.data && command.data.media) {
        const media = (
          await tx.get(db.collection("media").doc(command.data.media.mediaId))
        ).data();
        if (
          !media ||
          media.orgId !== actor.orgId ||
          media.visibility !== "public" ||
          !media.path?.startsWith("media/public/" + actor.orgId + "/")
        )
          throw new CatalogueError(
            422,
            "Select a public image registered to your organization.",
          );
      }
      tx.set(ref, {
        ...command.data,
        orgId: actor.orgId,
        id: ref.id,
        revision: command.revision + 1,
        everPublished:
          previous?.everPublished === true ||
          command.data.status === "published",
        createdAt: previous?.createdAt ?? ts,
        createdBy: previous?.createdBy ?? actor.uid,
        updatedAt: ts,
        updatedBy: actor.uid,
      });
    }
    tx.create(audit, {
      id: audit.id,
      orgId: actor.orgId,
      actorUid: actor.uid,
      actorRole: actor.role,
      action: "experience." + command.action,
      collection: ref.parent.id,
      docId: ref.id,
      path: ref.path,
      previousRevision: command.revision,
      beforeStatus: previous?.status ?? null,
      afterStatus:
        command.action === "deleteDraft" ? null : command.data.status,
      ts,
      createdAt: ts,
      updatedAt: ts,
      createdBy: actor.uid,
      updatedBy: actor.uid,
    });
  });
}
