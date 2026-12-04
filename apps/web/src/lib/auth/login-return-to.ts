/** Only supported internal account handoffs may override the dashboard redirect. */
export function loginReturnTo(next?: string): string | undefined {
  if (!next) return undefined;
  if (next === "/client/messages") return next;
  if (/^\/connect-(?:travel|whatsapp)\?token=[a-f0-9]{64}$/.test(next))
    return next;
  if (next === "/plan-my-trip") return next;
  if (
    /^\/plan-my-trip\?(?:plan=[a-zA-Z0-9_-]{1,160}&)?view=(?:quote|itinerary)$/.test(
      next,
    )
  )
    return next;
  return undefined;
}
