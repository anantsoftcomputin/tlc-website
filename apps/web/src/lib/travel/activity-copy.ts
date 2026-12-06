/** Older saved plans contain generic place references after transient labels were removed. */
export function activityCopy(activity: {
  kind: string;
  description: string;
  planningNote?: string;
}) {
  const copy = activity.planningNote || activity.description;
  return activity.kind === "experience"
    ? copy.replace(/\b(?:the\s+)?a sightseeing stop\b/gi, "this stop")
    : copy;
}
