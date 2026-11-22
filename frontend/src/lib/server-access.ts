import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError, backendApi } from "./api";
import { backendOrigin, sessionToken } from "./auth";
import type { WorkspaceState } from "./types";

/** The signed-in visitor's workspace, read on the server, or null when
 *  there is no valid session. */
export async function readState(): Promise<WorkspaceState | null> {
  const token = sessionToken(await cookies());
  if (!token) return null;
  try {
    return await backendApi<WorkspaceState>(backendOrigin, token, "/state");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/** A page that needs a session (and, optionally, admin access). */
export async function requireState({ admin = false } = {}) {
  const state = await readState();
  if (!state) redirect("/");
  if (admin && state.user.role !== "admin") redirect("/");
  return state;
}
