"use client";

import { useState, type FormEvent } from "react";
import { FormDialog } from "@/components/form-dialog";
import { Select } from "@/components/select";
import { closeDialog, openDialog } from "@/lib/dialogs";
import { currentState, mutate } from "@/lib/mutations";
import { teamLabel } from "./forms";
import { getView, normalizeName, setView } from "./view-state";

export function openCategoryForm() {
  openDialog(
    <FormDialog
      title="New category"
      onSubmit={async (value) => {
        const name = normalizeName(value.name);
        if (!(await mutate("categories", { name }))) return false;
        setView({ section: name, query: "" });
        requestAnimationFrame(() =>
          document
            .querySelector(".tab.active")
            ?.scrollIntoView({ block: "nearest", inline: "nearest" }),
        );
        return true;
      }}
    >
      <label>
        Name
        <input
          name="name"
          maxLength={60}
          placeholder="Category name"
          required
          autoFocus
        />
      </label>
    </FormDialog>,
  );
}

export function openRenameCategory(name: string) {
  openDialog(
    <FormDialog
      title="Rename category"
      onSubmit={async (v) => {
        const ok = await mutate("categories/rename", {
          name,
          newName: v.newName,
        });
        if (ok && getView().section === name)
          setView({ section: normalizeName(v.newName) });
        return ok;
      }}
    >
      <label>
        Name
        <input name="newName" maxLength={60} required defaultValue={name} />
      </label>
    </FormDialog>,
  );
}

export function openDeleteCategory(name: string) {
  const state = currentState();
  if (!state) return;
  const teamIds = state.teams
      .filter((t) => t.section === name)
      .map((t) => t.id),
    inside = state.members.filter((m) => teamIds.includes(m.teamId));
  const roots = new Map(state.members.map((m) => [m.id, m.copyOf ?? m.id]));
  const elsewhere = inside.filter((m) =>
      state.members.some(
        (o) =>
          o.id !== m.id &&
          roots.get(o.id) === roots.get(m.id) &&
          !teamIds.includes(o.teamId),
      ),
    ).length,
    moving = inside.length - elsewhere;
  const targets = state.teams.filter((t) => t.section !== name);
  openDialog(
    <FormDialog
      title={`Delete “${name}”?`}
      submitLabel="Delete category"
      onSubmit={async (v) => {
        if (
          !(await mutate("categories/delete", {
            name,
            moveTo: Number(v.moveTo),
          }))
        )
          return false;
        setView({ section: "All teams" });
        return true;
      }}
    >
      {inside.length ? (
        <>
          {moving ? (
            <>
              <label>
                Move {moving} {moving === 1 ? "person" : "people"} to
                <Select
                  name="moveTo"
                  label={`Move ${moving} ${moving === 1 ? "person" : "people"} to`}
                  options={targets.map((t) => ({
                    value: String(t.id),
                    label: teamLabel(t),
                  }))}
                />
              </label>
              <p>Their tasks and priorities move with them.</p>
            </>
          ) : (
            <input type="hidden" name="moveTo" value={targets[0]?.id} />
          )}
          {elsewhere ? (
            <p>
              {elsewhere} {elsewhere === 1 ? "person is" : "people are"} also in
              another category and will stay there; this category’s copy and its
              tasks are removed.
            </p>
          ) : null}
        </>
      ) : (
        <p>This category is empty.</p>
      )}
    </FormDialog>,
  );
}

// Pick which people can edit this one category. Admins can already edit everything.
export function openCategoryAccess(name: string) {
  openDialog(<CategoryAccess name={name} />);
}

function CategoryAccess({ name }: { name: string }) {
  const state = currentState()!;
  const [chosen, setChosen] = useState(
    () => new Set(state.categoryEditors?.[name] || []),
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const byEmail = new Map<string, { name: string; section: string }>();
  for (const m of state.members)
    if (m.email && !byEmail.has(m.email.toLowerCase()))
      byEmail.set(m.email.toLowerCase(), m);
  const people = [...byEmail.entries()].sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  for (const email of state.categoryEditors?.[name] || [])
    if (!byEmail.has(email)) people.push([email, { name: email, section: "" }]);
  const q = search.trim().toLowerCase(),
    rows = people.filter(
      ([email, m]) => !q || `${m.name} ${email}`.toLowerCase().includes(q),
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (await mutate("categories/editors", { name, emails: [...chosen] }))
        closeDialog();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Edit access · {name}</h2>
      <form id="access-form" onSubmit={submit}>
        <p>
          People selected here can edit tasks for everyone in{" "}
          <strong>{name}</strong> only. Admins can already edit every category.
        </p>
        <label>
          Search people
          <input
            id="access-search"
            type="search"
            placeholder="Name or email"
            autoComplete="off"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="people-select-toolbar">
          <span id="access-count" role="status">
            {chosen.size} with edit access
          </span>
          <button type="button" onClick={() => setChosen(new Set())}>
            Clear
          </button>
        </div>
        <div id="access-results" className="people-results">
          {rows.length ? (
            rows.map(([email, m]) => (
              <label className="people-option" key={email}>
                <input
                  type="checkbox"
                  value={email}
                  checked={chosen.has(email)}
                  onChange={(e) => {
                    const next = new Set(chosen);
                    if (e.target.checked) next.add(email);
                    else next.delete(email);
                    setChosen(next);
                  }}
                />
                <span>
                  <strong>{m.name}</strong>
                  <small>
                    {email}
                    {m.section ? ` · ${m.section}` : ""}
                  </small>
                </span>
              </label>
            ))
          ) : (
            <div className="empty">No people with an email match.</div>
          )}
        </div>
        <div className="actions">
          <button type="button" onClick={closeDialog}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Save access
          </button>
        </div>
        <p className="error" role="alert"></p>
      </form>
    </>
  );
}
