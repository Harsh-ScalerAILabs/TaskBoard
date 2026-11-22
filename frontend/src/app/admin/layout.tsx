import { AdminShell } from "@/features/admin/admin-shell";
import { requireState } from "@/lib/server-access";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const state = await requireState({ admin: true });
  return <AdminShell initial={state}>{children}</AdminShell>;
}
