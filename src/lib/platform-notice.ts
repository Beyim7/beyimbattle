// Existing installations can still have the original default notice stored.
export function platformNotice(rules: string) {
  return rules.replace(/\bNo\s+emulators,\s+no teaming\b/i, "No teaming");
}
