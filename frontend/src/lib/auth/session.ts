import { useSyncExternalStore } from "react";

import { sessionEvents, tokenStore } from "@/lib/api";
import type { SessionEndReason } from "@/lib/api/client";

const subscribe = (listener: () => void) => tokenStore.subscribe(listener);
const hasSession = () => tokenStore.get() !== null;

/** True while this tab holds a session (tokens in memory). Re-renders when the session starts or ends. */
export function useIsAuthenticated(): boolean {
  return useSyncExternalStore(subscribe, hasSession, hasSession);
}

/**
 * Why the last session ended (null while signed in or before any session).
 * Used so that a deliberate sign-out does NOT remember "return to" the previous user's page.
 */
let lastEndReason: SessionEndReason | null = null;

sessionEvents.subscribe((event) => {
  if (event.type === "ended") lastEndReason = event.reason;
});
tokenStore.subscribe(() => {
  if (tokenStore.get() !== null) lastEndReason = null;
});

export function lastSessionEndReason(): SessionEndReason | null {
  return lastEndReason;
}

/** Test helper: forget the previous session's end reason. */
export function resetSessionEndReason(): void {
  lastEndReason = null;
}
