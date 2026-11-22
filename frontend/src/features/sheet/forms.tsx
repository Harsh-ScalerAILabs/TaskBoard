"use client";

import { DateField } from "@/components/date-picker";
import { FormDialog } from "@/components/form-dialog";
import { Select, type SelectOption } from "@/components/select";
import { openDialog } from "@/lib/dialogs";
import { currentState, mutate } from "@/lib/mutations";
import type { Member, WorkspaceState } from "@/lib/types";
import { getView, localToday } from "./view-state";

export const teamLabel = (t: { name: string; section: string }) =>
  t.section === t.name ? t.section : t.name;

export const postOptions = (state: WorkspaceState): SelectOption[] => [
  { value: "", label: "Not set" },
  ...(state.designations || []).map((d) => ({
    value: String(d.id),
    label: d.name,
  })),
];
export const typeOptions = (state: WorkspaceState): SelectOption[] => [
  { value: "", label: "Not set" },
  ...(state.employmentTypes || []).map((t) => ({
    value: t.key,
    label: t.name,
  })),
];
export const postName = (state: WorkspaceState, id?: number | null) =>
  state.designations?.find((d) => d.id === id)?.name || "";
export const typeName = (state: WorkspaceState, key?: string | null) =>
  state.employmentTypes?.find((t) => t.key === key)?.name || "";

export function openMemberForm(
  m: Partial<Member> = {},
  { withAccess = false }: { withAccess?: boolean } = {},
) {
  const state = currentState();
  if (!state) return;
  const admin = state.user.role === "admin";
  const section = getView().section;
  const teams = admin
    ? state.teams
    : state.teams.filter((t) => t.id === m.teamId);
  const teamId = admin
    ? (m.teamId ?? state.teams.find((t) => t.section === section)?.id)
    : m.teamId;
  openDialog(
    <FormDialog
      title={m.id ? "Edit person" : "New member"}
      onSubmit={(v) =>
        mutate("member", { ...v, teamId: Number(v.teamId), id: m.id })
      }
    >
      <label>
        Name
        <input
          name="name"
          required
          maxLength={200}
          defaultValue={m.name || ""}
        />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          maxLength={254}
          defaultValue={m.email || ""}
          placeholder={admin ? `name@${state.allowedDomain}` : undefined}
        />
      </label>
      <label>
        Section
        <Select
          name="teamId"
          label="Section"
          defaultValue={teamId !== undefined ? String(teamId) : undefined}
          options={teams.map((t) => ({
            value: String(t.id),
            label: admin ? teamLabel(t) : t.name,
          }))}
        />
      </label>
      {admin && (
        <div className="form-row">
          <label>
            Post
            <Select
              name="designationId"
              label="Post"
              defaultValue={m.designationId ? String(m.designationId) : ""}
              options={postOptions(state)}
            />
          </label>
          <label>
            Type
            <Select
              name="employmentType"
              label="Type"
              defaultValue={m.employmentType || ""}
              options={typeOptions(state)}
            />
          </label>
        </div>
      )}
      {admin && (
        <label>
          Joined on
          <DateField
            name="joinedOn"
            label="Joined on"
            defaultValue={m.id ? m.joinedOn || "" : m.joinedOn || localToday()}
          />
        </label>
      )}
      {withAccess && (
        <label>
          Access
          <Select
            name="access"
            label="Access"
            options={[
              { value: "viewer", label: "Non-admin" },
              { value: "admin", label: "Admin" },
            ]}
          />
        </label>
      )}
      {admin && (
        <p>
          Days before the join date appear blank and can’t be edited. Post and
          type are visible only to admins.
        </p>
      )}
    </FormDialog>,
  );
}

export function openPasswordForm() {
  openDialog(
    <FormDialog
      title="Change your password"
      onSubmit={(v) => mutate("password", v)}
    >
      <label>
        Current password
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <label>
        New password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          required
        />
      </label>
      <p>Other signed-in sessions will be signed out.</p>
    </FormDialog>,
  );
}
