"use client";

import { FormDialog } from "@/components/form-dialog";
import { Select } from "@/components/select";
import { closeDialog, openDialog } from "@/lib/dialogs";
import { mutate } from "@/lib/mutations";
import { useAccounts } from "@/lib/queries";
import type { Account, WorkspaceState } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export function AccessPage() {
  const state = useWorkspace();
  const admin = state.user.role === "admin";
  const { data, error } = useAccounts(admin, state.revision);
  const users: Account[] | undefined = admin ? data : [state.user];
  return (
    <main className="sheet access-page">
      <header className="page-head">
        <h1>Access</h1>
        <span className="spacer"></span>
      </header>
      <h2>Workspace permissions</h2>
      <p>
        Your access: <strong>{admin ? "Admin" : "Non-admin"}</strong>
      </p>
      <div className="access-roles">
        <section>
          <h3>Admin</h3>
          <p>
            Edit tasks, people and sections. Manage accounts and permissions.
            Rearrange rows and columns.
          </p>
        </section>
        <section>
          <h3>Non-admin · default</h3>
          <p>
            Everyone who is not an admin has this access automatically. View
            tasks and rearrange rows, columns and table sizes in your own
            browser. Task content, people and workspace access stay read-only.
          </p>
        </section>
      </div>
      <div className="access-heading">
        <h2>{admin ? "Admins" : "Your account"}</h2>
        {admin && (
          <button
            className="primary"
            id="new-account"
            disabled={!users}
            onClick={() => users && addAdmin(state, users)}
          >
            ＋ Add admin
          </button>
        )}
      </div>
      <div id="access-accounts" aria-live="polite">
        {users
          ? (admin ? users.filter((u) => u.role === "admin") : users).map(
              (u) => (
                <div className="access-account" key={u.id}>
                  <div>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </div>
                  <span className="access-badge">
                    {u.role === "admin" ? "Admin" : "Non-admin"}
                  </span>
                  {admin && (
                    <button onClick={() => removeAdmin(u)}>Remove admin</button>
                  )}
                </div>
              ),
            )
          : error
            ? error.message
            : "Loading…"}
      </div>
    </main>
  );
}

function removeAdmin(u: Account) {
  openDialog(
    <FormDialog
      title="Remove admin access"
      submitLabel="Remove admin"
      onSubmit={() => mutate("user-access", { id: u.id, role: "viewer" })}
    >
      <p>
        {u.name} · {u.email}
      </p>
      <p>
        This account will return to the default Non-admin access and be signed
        out of existing sessions.
      </p>
    </FormDialog>,
  );
}

function userForm(state: WorkspaceState) {
  openDialog(
    <FormDialog
      title="Add admin"
      onSubmit={(v) => mutate("users", { ...v, role: "admin" })}
    >
      <label>
        Name
        <input name="name" required />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          required
          placeholder={
            state.passwordLogin ? undefined : `name@${state.allowedDomain}`
          }
        />
      </label>
      {state.passwordLogin && (
        <label>
          Temporary password
          <input
            name="password"
            type="password"
            minLength={12}
            required
            autoComplete="new-password"
          />
        </label>
      )}
      <p>
        This account will have Admin access
        {state.passwordLogin ? "" : " and signs in with Google"}. Everyone else
        is Non-admin by default.
      </p>
    </FormDialog>,
  );
}

function addAdmin(state: WorkspaceState, users: Account[]) {
  const candidates = users.filter((u) => u.role !== "admin");
  if (!candidates.length) {
    userForm(state);
    return;
  }
  openDialog(
    <FormDialog
      title="Add admin"
      onSubmit={(v) =>
        mutate("user-access", { id: Number(v.id), role: "admin" })
      }
      leading={
        <button
          type="button"
          onClick={() => {
            closeDialog();
            userForm(state);
          }}
        >
          Create new admin account
        </button>
      }
    >
      <label>
        Existing account
        <Select
          name="id"
          label="Existing account"
          options={candidates.map((u) => ({
            value: String(u.id),
            label: `${u.name} · ${u.email}`,
          }))}
        />
      </label>
      <p>
        Grant Admin access to this account. Everyone else remains Non-admin by
        default.
      </p>
    </FormDialog>,
  );
}
