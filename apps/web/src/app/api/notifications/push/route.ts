import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { isVerifiedClient } from "@/lib/auth/verified-identity";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { clientCustomers } from "@/repositories/firebase/client-identity-repository";
import { hasTrustedOrigin } from "@/lib/security/request-origin";
import {
  orgPushKeys,
  pushSubscriptionSchema,
  subscriptionId,
} from "@/lib/notifications/web-push";
const headers = { "Cache-Control": "private, no-store" };
async function identity() {
  const user = await getSessionUser();
  return user && (user.role !== "customer" || isVerifiedClient(user))
    ? user
    : null;
}
export async function GET() {
  const user = await identity();
  if (!user)
    return NextResponse.json(
      { error: "Please sign in to manage notifications." },
      { status: 401, headers },
    );
  const keys = await orgPushKeys(getAdminFirestore(), user.orgId);
  return NextResponse.json({ publicKey: keys.publicKey }, { headers });
}
export async function POST(request: Request) {
  if (!hasTrustedOrigin(request))
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const user = await identity();
  if (!user)
    return NextResponse.json(
      { error: "Please sign in first." },
      { status: 401 },
    );
  const parsed = pushSubscriptionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: "This device could not be registered for notifications." },
      { status: 400 },
    );
  const db = getAdminFirestore();
  const ref = db
    .collection("pushSubscriptions")
    .doc(subscriptionId(parsed.data.endpoint));
  const devices = await db
    .collection("pushSubscriptions")
    .where("orgId", "==", user.orgId)
    .where("uid", "==", user.uid)
    .limit(10)
    .get();
  if (devices.size >= 10 && !devices.docs.some((doc) => doc.id === ref.id))
    return NextResponse.json(
      { error: "The device limit has been reached for this account." },
      { status: 409 },
    );
  const customers = user.role === "customer" ? await clientCustomers(user) : [];
  await ref.set({
    orgId: user.orgId,
    uid: user.uid,
    customerIds: customers.map((customer) => customer.id),
    customerScopes: customers.map((customer) =>
      JSON.stringify([user.orgId, customer.id]),
    ),
    subscription: parsed.data,
    updatedAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true }, { headers });
}
export async function DELETE(request: Request) {
  if (!hasTrustedOrigin(request))
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const user = await identity();
  if (!user)
    return NextResponse.json(
      { error: "Please sign in first." },
      { status: 401 },
    );
  const data = await request.json().catch(() => null);
  if (typeof data?.endpoint !== "string")
    return NextResponse.json(
      { error: "Choose a registered device." },
      { status: 400 },
    );
  const ref = getAdminFirestore()
    .collection("pushSubscriptions")
    .doc(subscriptionId(data.endpoint));
  const existing = (await ref.get()).data();
  if (existing && (existing.orgId !== user.orgId || existing.uid !== user.uid))
    return NextResponse.json(
      { error: "This device is not registered to your account." },
      { status: 403 },
    );
  await ref.delete();
  return NextResponse.json({ ok: true }, { headers });
}
