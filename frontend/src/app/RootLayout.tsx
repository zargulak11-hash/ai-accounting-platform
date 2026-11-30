import { Outlet } from "react-router";

import { SessionWatcher } from "./SessionWatcher";

export function RootLayout() {
  return (
    <>
      <SessionWatcher />
      <Outlet />
    </>
  );
}
