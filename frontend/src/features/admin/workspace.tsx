"use client";

import type { WorkspaceState } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** Seeds the workspace cache from the server-side read for the pages below. */
export function Workspace({
  initial,
  children,
}: {
  initial: WorkspaceState;
  children: React.ReactNode;
}) {
  useWorkspace(initial);
  return <>{children}</>;
}
