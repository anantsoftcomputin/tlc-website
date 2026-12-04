import { NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/roles";
import { getAdminFirestore } from "@/lib/firebase/admin";
import { hasTrustedOrigin } from "@/lib/security/request-origin";
import {
  applyLeadAction,
  leadActionSchema,
  LeadActionError,
  readLeadWorkspace,
} from "@/lib/crm/lead-actions";
import { notifyLeadClient } from "@/lib/notifications/web-push";
import { consumePublicRateLimit } from "@/lib/security/public-request";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
export async function GET(_request: Request, context: Context) {
  const user = await getAdminUser();
  if (!user || !hasPermission(user.role, "leads:read"))
    return NextResponse.json(
      { error: "CRM access required." },
      { status: 403 },
    );
  const { id } = await context.params;
  if (!/^[\w-]{1,160}$/.test(id))
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  try {
    return NextResponse.json(
      await readLeadWorkspace(getAdminFirestore(), user, id),
      { headers },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof LeadActionError
            ? error.message
            : "Could not load the lead workspace.",
      },
      {
        status: error instanceof LeadActionError ? error.status : 503,
        headers,
      },
    );
  }
}
export async function POST(request: Request, context: Context) {
  if (!hasTrustedOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const user = await getAdminUser();
  if (!user || !hasPermission(user.role, "crm:write"))
    return NextResponse.json(
      { error: "CRM write access required." },
      { status: 403 },
    );
  const { id } = await context.params;
  if (!/^[\w-]{1,160}$/.test(id))
    return NextResponse.json({ error: "Lead not found." }, { status: 404 });
  const parsed = leadActionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Check the action details." },
      { status: 400 },
    );
  if (
    !(
      await consumePublicRateLimit(
        `lead-action:${user.orgId}:${user.uid}`,
        60,
        60000,
      )
    ).allowed
  )
    return NextResponse.json(
      { error: "Please wait a moment before trying again." },
      { status: 429 },
    );
  try {
    const db = getAdminFirestore();
    const result = await applyLeadAction(db, user, id, parsed.data);
    const pushStatus =
      result.notify &&
      result.customerId &&
      result.conversationId &&
      result.messageId
        ? await notifyLeadClient(db, {
            orgId: user.orgId,
            customerId: result.customerId,
            conversationId: result.conversationId,
            messageId: result.messageId,
          })
        : undefined;
    return NextResponse.json(
      { ...result, ...(pushStatus ? { pushStatus } : {}) },
      { headers },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof LeadActionError
            ? error.message
            : "Could not save the action. Your entries are preserved; please retry.",
      },
      {
        status: error instanceof LeadActionError ? error.status : 503,
        headers,
      },
    );
  }
}
