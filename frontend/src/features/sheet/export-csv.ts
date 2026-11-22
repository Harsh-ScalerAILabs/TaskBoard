import type { Member, WorkspaceState } from "@/lib/types";
import { postName, typeName } from "./forms";

export function exportCsv(
  state: WorkspaceState,
  rows: Member[],
  dates: string[],
  week: string,
) {
  const safe = (value: unknown) => {
    let v = String(value);
    if (/^[=+@-]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  };
  const admin = state.user.role === "admin",
    extra = (m: Member) =>
      admin
        ? [postName(state, m.designationId), typeName(state, m.employmentType)]
        : [];
  const data = [
    ["Name", "Email", "Team", ...(admin ? ["Post", "Type"] : []), ...dates],
    ...rows.map((m) => [
      m.name,
      m.email,
      state.teams.find((t) => t.id === m.teamId)?.name ?? "",
      ...extra(m),
      ...dates.map(
        (d) =>
          (state.priorities?.[`${m.id}:${d}`] ? "[PRIORITY] " : "") +
          (state.assignments[`${m.id}:${d}`] || ""),
      ),
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob([data.map((row) => row.map(safe).join(",")).join("\r\n")], {
      type: "text/csv",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `allocations-${week}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
