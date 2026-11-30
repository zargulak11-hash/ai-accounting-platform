/**
 * Validates the "return to" path remembered when a signed-out user opened a protected page.
 * Only same-app paths are accepted ("/b/…"), never "//host", "/\\host" or absolute URLs (open-redirect safe).
 */
export function safeReturnPath(state: unknown): string | null {
  if (typeof state !== "object" || state === null || !("from" in state)) return null;
  const from = state.from;
  if (typeof from !== "string" || !from.startsWith("/") || from.startsWith("//") || from.includes("\\")) {
    return null;
  }
  return from;
}
