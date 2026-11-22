"use client";

import { useState } from "react";
import { FormDialog } from "@/components/form-dialog";
import { Select } from "@/components/select";
import { openDialog } from "@/lib/dialogs";
import { mutate } from "@/lib/mutations";
import { useAdminPeople } from "@/lib/queries";
import type { AdminPerson, Role, WorkspaceState } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";
import {
  openMemberForm,
  postOptions,
  typeOptions,
} from "@/features/sheet/forms";
import { StatCard, peopleTips } from "./stat-card";

type Filter = {
  q: string;
  section: string;
  post: string;
  type: string;
  access: string;
};
// Kept across visits to the page, as before.
const savedFilter: Filter = {
  q: "",
  section: "",
  post: "",
  type: "",
  access: "",
};

export function PeoplePage() {
  const state = useWorkspace();
  const [filter, setFilterState] = useState({ ...savedFilter });
  const setFilter = (patch: Partial<Filter>) => {
    Object.assign(savedFilter, patch);
    setFilterState({ ...savedFilter });
  };
  const { data, error } = useAdminPeople(state.revision);
  return (
    <main className="sheet admin-page">
      <header className="page-head">
        <h1>Team members</h1>
        <span className="spacer"></span>
        <button
          className="primary"
          id="admin-add-member"
          onClick={() => openMemberForm({}, { withAccess: true })}
        >
          ＋ Add member
        </button>
      </header>
      <p className="admin-note">
        Post and employment type are visible only to admins.
      </p>
      <div id="people-summary" className="stat-row">
        {data && (
          <Summary
            people={data.people}
            state={state}
            filter={filter}
            setFilter={setFilter}
          />
        )}
      </div>
      <div className="toolbar admin-filters">
        <input
          className="search"
          id="people-q"
          type="search"
          placeholder="Search name or email"
          aria-label="Search people"
          value={filter.q}
          onChange={(e) => setFilter({ q: e.target.value })}
        />
        <Select
          id="people-f-section"
          label="Filter by section"
          value={filter.section}
          onChange={(section) => setFilter({ section })}
          options={[
            { value: "", label: "All sections" },
            ...state.sections.map((s) => ({ value: s, label: s })),
          ]}
        />
        <Select
          id="people-f-post"
          label="Filter by post"
          value={filter.post}
          onChange={(post) => setFilter({ post })}
          options={[
            { value: "", label: "All posts" },
            { value: "none", label: "Post not set" },
            ...(state.designations || []).map((d) => ({
              value: String(d.id),
              label: d.name,
            })),
          ]}
        />
        <Select
          id="people-f-type"
          label="Filter by type"
          value={filter.type}
          onChange={(type) => setFilter({ type })}
          options={[
            { value: "", label: "All types" },
            ...(state.employmentTypes || []).map((t) => ({
              value: t.key,
              label: t.name,
            })),
            { value: "none", label: "Type not set" },
          ]}
        />
        <Select
          id="people-f-access"
          label="Filter by access"
          value={filter.access}
          onChange={(access) => setFilter({ access })}
          options={[
            { value: "", label: "All access" },
            { value: "admin", label: "Admins" },
            { value: "viewer", label: "Non-admins" },
          ]}
        />
      </div>
      <div id="people-table" aria-live="polite">
        {data ? (
          <PeopleTable people={data.people} state={state} filter={filter} />
        ) : error ? (
          error.message
        ) : (
          "Loading…"
        )}
      </div>
    </main>
  );
}

// Stat cards come from the workspace's own types; clicking one filters the table by it.
function Summary({
  people,
  state,
  filter,
  setFilter,
}: {
  people: AdminPerson[];
  state: WorkspaceState;
  filter: Filter;
  setFilter: (patch: Partial<Filter>) => void;
}) {
  const count = (f: (p: AdminPerson) => boolean) => people.filter(f).length;
  const cards: [string, number, "" | "type" | "access", string][] = [
    ["People", people.length, "", ""],
    ...(state.employmentTypes || []).map(
      (t) =>
        [t.name, count((p) => p.employmentType === t.key), "type", t.key] as [
          string,
          number,
          "type",
          string,
        ],
    ),
    ["Type not set", count((p) => !p.employmentType), "type", "none"],
    ["Admins", count((p) => p.access === "admin"), "access", "admin"],
  ];
  // People is purple, Admins amber, "Type not set" grey; types take the next
  // tone in order.
  const typeTones = ["blue", "green", "teal", "pink", "orange", "red"];
  let typeIndex = 0;
  const tone = (key: string, value: string) =>
    !key
      ? "purple"
      : key === "access"
        ? "amber"
        : value === "none"
          ? "grey"
          : typeTones[typeIndex++ % typeTones.length];
  return (
    <>
      {cards.map((card) => {
        const [label, n, key, value] = card;
        const on = key ? filter[key] === value : !filter.type && !filter.access;
        const button = (
          <button
            type="button"
            className={`stat glass glass-${tone(key, value)} ${on ? "active" : ""}`}
            data-stat-key={key}
            data-stat-value={value}
            aria-pressed={on}
            title={key ? `Show only ${label}` : "Clear type and access filters"}
            onClick={() => {
              if (!key) setFilter({ type: "", access: "" });
              else setFilter({ [key]: filter[key] === value ? "" : value });
            }}
          >
            <strong>{n}</strong>
            <span>{label}</span>
          </button>
        );
        return (
          <StatCard
            key={`${key}:${value}`}
            card={button}
            tip={peopleTips(card, people)}
          />
        );
      })}
    </>
  );
}

function PeopleTable({
  people,
  state,
  filter: f,
}: {
  people: AdminPerson[];
  state: WorkspaceState;
  filter: Filter;
}) {
  const q = f.q.trim().toLowerCase();
  const rows = people.filter(
    (p) =>
      (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)) &&
      (!f.section || p.sections.includes(f.section)) &&
      (!f.post ||
        (f.post === "none"
          ? !p.designationId
          : String(p.designationId) === f.post)) &&
      (!f.type ||
        (f.type === "none"
          ? !p.employmentType
          : p.employmentType === f.type)) &&
      (!f.access ||
        (f.access === "admin" ? p.access === "admin" : p.access !== "admin")),
  );
  if (!rows.length)
    return <div className="empty">No people match these filters.</div>;
  const saveProfile = (
    p: AdminPerson,
    patch: { designationId?: string; employmentType?: string },
  ) =>
    mutate("member-profile", {
      id: p.id,
      designationId:
        (patch.designationId ?? String(p.designationId ?? "")) || null,
      employmentType: (patch.employmentType ?? p.employmentType ?? "") || null,
    });
  function changeAccess(p: AdminPerson, role: Role) {
    if (p.self && role !== "admin") {
      openDialog(
        <FormDialog
          title="Remove your own admin access?"
          submitLabel="Remove my admin access"
          onSubmit={() => mutate("member-access", { id: p.id, role })}
        >
          <p>
            You will become a Non-admin and be signed out. Another admin will
            have to restore your access.
          </p>
        </FormDialog>,
      );
      return;
    }
    mutate("member-access", { id: p.id, role });
  }
  return (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table" aria-label="Team members">
          <thead>
            <tr>
              <th>Person</th>
              <th>Sections</th>
              <th>Post</th>
              <th>Type</th>
              <th>Access</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const why = !p.email
                ? "Add an email to grant access"
                : !state.passwordLogin &&
                    !p.email.toLowerCase().endsWith("@" + state.allowedDomain)
                  ? `Only @${state.allowedDomain} emails can be admins`
                  : "";
              return (
                <tr key={p.id} data-person-row={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                    <small>{p.email || "No email"}</small>
                  </td>
                  <td>{p.sections.join(", ")}</td>
                  <td>
                    <Select
                      key={`post:${p.id}:${p.designationId}`}
                      label={`Post for ${p.name}`}
                      defaultValue={
                        p.designationId ? String(p.designationId) : ""
                      }
                      onChange={(v) => saveProfile(p, { designationId: v })}
                      options={postOptions(state)}
                    />
                  </td>
                  <td>
                    <Select
                      key={`type:${p.id}:${p.employmentType}`}
                      label={`Type for ${p.name}`}
                      defaultValue={p.employmentType || ""}
                      onChange={(v) => saveProfile(p, { employmentType: v })}
                      options={typeOptions(state)}
                    />
                  </td>
                  <td>
                    <Select
                      key={`${p.id}:${p.access}`}
                      label={`Access for ${p.name}`}
                      value={p.access === "admin" ? "admin" : "viewer"}
                      onChange={(v) => changeAccess(p, v as Role)}
                      disabled={Boolean(why)}
                      title={why || undefined}
                      options={[
                        { value: "viewer", label: "Non-admin" },
                        { value: "admin", label: "Admin" },
                      ]}
                    />
                    {p.self ? <small>You</small> : null}
                  </td>
                  <td>
                    <button
                      onClick={() => {
                        const m = state.members.find((m) => m.id === p.id);
                        if (m) openMemberForm(m);
                      }}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="admin-note">
        {rows.length} of {people.length} people
      </p>
    </>
  );
}
