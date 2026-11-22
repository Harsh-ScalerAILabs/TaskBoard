"use client";

import { useState, type FormEvent } from "react";
import { FormDialog } from "@/components/form-dialog";
import { openDialog } from "@/lib/dialogs";
import { mutate } from "@/lib/mutations";
import { useWorkspace } from "@/lib/workspace";

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

type Item = { id: string | number; name: string; count: number };

/** Posts and Types: add, rename and remove a named list that people use. */
function ListPage({
  title,
  note,
  noun,
  placeholder,
  formId,
  items,
  add,
  rename,
  remove,
}: {
  title: string;
  note: string;
  noun: string;
  placeholder: string;
  formId: string;
  items: Item[];
  add: (name: string) => Promise<boolean>;
  rename: (item: Item, name: string) => Promise<boolean>;
  remove: (item: Item) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    if (await add(String(new FormData(form).get("name")))) form.reset();
    setBusy(false);
  }
  return (
    <main className="sheet admin-page">
      <header className="page-head">
        <h1>{title}</h1>
        <span className="spacer"></span>
      </header>
      <p className="admin-note">{note}</p>
      <form id={formId} className="post-add" onSubmit={submit}>
        <input
          name="name"
          maxLength={60}
          placeholder={placeholder}
          aria-label={`New ${noun} name`}
          required
        />
        <button className="primary" disabled={busy}>
          Add {noun}
        </button>
      </form>
      <div className="post-list">
        {items.length ? (
          items.map((item) => (
            <div className="post-row" key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <small>{people(item.count)}</small>
              </div>
              <button
                onClick={() =>
                  openDialog(
                    <FormDialog
                      title={`Rename ${noun}`}
                      onSubmit={(v) => rename(item, v.name)}
                    >
                      <label>
                        Name
                        <input
                          name="name"
                          maxLength={60}
                          required
                          defaultValue={item.name}
                        />
                      </label>
                    </FormDialog>,
                  )
                }
              >
                Rename
              </button>
              <button
                onClick={() =>
                  openDialog(
                    <FormDialog
                      title={`Remove “${item.name}”?`}
                      submitLabel={`Remove ${noun}`}
                      onSubmit={() => remove(item)}
                    >
                      <p>
                        {item.count
                          ? `${people(item.count)} will have their ${noun} set to “Not set”.`
                          : `No one currently has this ${noun}.`}
                      </p>
                    </FormDialog>,
                  )
                }
              >
                Remove
              </button>
            </div>
          ))
        ) : (
          <div className="empty">No {noun}s yet.</div>
        )}
      </div>
    </main>
  );
}

export function PostsPage() {
  const state = useWorkspace();
  const counts = new Map<number, number>();
  for (const m of state.members)
    if (m.designationId && !m.copyOf)
      counts.set(m.designationId, (counts.get(m.designationId) || 0) + 1);
  return (
    <ListPage
      title="Posts"
      note="Posts like QA Lead or MTS 1 are visible only to admins. Removing a post sets affected people to “Not set”."
      noun="post"
      placeholder="New post, e.g. MTS 3"
      formId="add-post"
      items={(state.designations || []).map((d) => ({
        id: d.id,
        name: d.name,
        count: counts.get(d.id) || 0,
      }))}
      add={(name) => mutate("designations", { op: "add", name })}
      rename={(item, name) =>
        mutate("designations", { op: "rename", id: item.id, name })
      }
      remove={(item) => mutate("designations", { op: "remove", id: item.id })}
    />
  );
}

export function TypesPage() {
  const state = useWorkspace();
  const counts = new Map<string, number>();
  for (const m of state.members)
    if (m.employmentType && !m.copyOf)
      counts.set(m.employmentType, (counts.get(m.employmentType) || 0) + 1);
  return (
    <ListPage
      title="Types"
      note="Employment types like Full-time or Intern are visible only to admins. Each type gets its own card on Team members. Removing a type sets affected people to “Not set”."
      noun="type"
      placeholder="New type, e.g. Part-time"
      formId="add-type"
      items={(state.employmentTypes || []).map((t) => ({
        id: t.key,
        name: t.name,
        count: counts.get(t.key) || 0,
      }))}
      add={(name) => mutate("employment-types", { op: "add", name })}
      rename={(item, name) =>
        mutate("employment-types", { op: "rename", key: item.id, name })
      }
      remove={(item) =>
        mutate("employment-types", { op: "remove", key: item.id })
      }
    />
  );
}
