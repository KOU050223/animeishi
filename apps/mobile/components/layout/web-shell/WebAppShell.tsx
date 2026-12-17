import type { ReactNode } from "react";

export function WebAppShell(_props: { children: ReactNode }): ReactNode {
  throw new Error("Platform-specific implementation should be resolved");
}
