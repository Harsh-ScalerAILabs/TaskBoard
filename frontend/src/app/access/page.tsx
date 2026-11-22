import { redirect } from "next/navigation";
import { requireState } from "@/lib/server-access";

/** Access is managed from the admin dashboard; everyone else gets the sheet. */
export default async function Access() {
  const state = await requireState();
  redirect(state.user.role === "admin" ? "/admin/access" : "/");
}
