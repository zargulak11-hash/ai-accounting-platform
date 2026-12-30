import { useEffect } from "react";

import { useTheme } from "./context";

/** Rendered inside the signed-in area: switches to the signed-in user's own appearance while it is mounted. */
export function ThemeUserBinding({ userId }: { userId: string }) {
  const { bindUser } = useTheme();
  useEffect(() => {
    bindUser(userId);
    return () => {
      bindUser(null);
    };
  }, [userId, bindUser]);
  return null;
}
