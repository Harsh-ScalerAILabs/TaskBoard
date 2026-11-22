"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchState } from "./queries";
import { keys } from "./query-keys";
import type { WorkspaceState } from "./types";

/** The workspace as last loaded. The page that renders first seeds it from
 *  the server-side read, so it is always present below a WorkspaceGate. */
export function useWorkspace(initial?: WorkspaceState): WorkspaceState {
  const { data } = useQuery({
    queryKey: keys.state(),
    queryFn: fetchState,
    initialData: initial,
    staleTime: Infinity,
  });
  return data as WorkspaceState;
}
