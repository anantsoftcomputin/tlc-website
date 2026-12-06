/** Remove explicitly rejected choices before extracting destinations or interests. */
export function positiveTravelRequest(message: string) {
  return message
    .replace(
      /\binstead of\s+[^,.!?;\n]+?(?=\s+(?:for|with|on|from)\s+|[,;.!?\n]|$)/gi,
      "",
    )
    .replace(
      /\b(?:not|avoid|exclude|no|without)\s+[^,.!?;\n]+?(?=\s+(?:but|to|in|for|with|on|from)\s+|[,;.!?\n]|$)/gi,
      "",
    )
    .replace(/\bbut\s+/gi, " ");
}
