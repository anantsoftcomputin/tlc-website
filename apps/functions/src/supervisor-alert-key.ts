import { createHash } from "node:crypto";
/** Each promised follow-up has its own alert identity; resolving one must not hide a later missed reminder. */
export function supervisorAlertKey(
  ruleKey: string,
  leadId: string,
  nextFollowUpAt?: string,
) {
  const canonicalDue =
    nextFollowUpAt && Number.isFinite(Date.parse(nextFollowUpAt))
      ? new Date(nextFollowUpAt).toISOString()
      : nextFollowUpAt;
  const suffix =
    ruleKey === "FOLLOWUP_MISSED" && nextFollowUpAt
      ? `-${createHash("sha256").update(canonicalDue!).digest("hex").slice(0, 12)}`
      : "";
  return {
    id: `${ruleKey.toLowerCase()}-${leadId}${suffix}`,
    dedupeKey: `${ruleKey}:${leadId}${suffix}`,
  };
}
