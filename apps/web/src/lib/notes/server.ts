import "server-only";
import { getSessionUser, type AdminUser } from "@/lib/auth/session";
import { isVerifiedClient } from "@/lib/auth/verified-identity";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { sharedNoteHints, travelNoteSchema, type TravelNote } from "./schema";
export async function notebookUser() {
  const user = await getSessionUser();
  return user?.role === "customer" &&
    isVerifiedClient(user) &&
    user.orgId === (process.env.TLC_ORG_ID || "tlc-vacations")
    ? user
    : null;
}
export function notebookCollection(user: AdminUser) {
  return getAdminFirestore()
    .collection("users")
    .doc(user.uid)
    .collection("travelNotes");
}
export async function readTravelNotes(user: AdminUser): Promise<TravelNote[]> {
  const snapshot = await notebookCollection(user).limit(100).get();
  return snapshot.docs
    .flatMap((doc) => {
      const { orgId, ...data } = doc.data();
      const parsed = travelNoteSchema.safeParse(data);
      return orgId === user.orgId && parsed.success ? [parsed.data] : [];
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
/** Per-note consent is independent of permission to use CRM history. Never read another account's notes. */
export async function taraNotebookContext() {
  try {
    const user = await notebookUser();
    return user ? sharedNoteHints(await readTravelNotes(user)) : [];
  } catch {
    return [];
  }
}
