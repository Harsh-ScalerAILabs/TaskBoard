"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { closeDialog, openDialog } from "@/lib/dialogs";
import { mutate, notice } from "@/lib/mutations";
import type { HeldMessage, WorkspaceState } from "@/lib/types";

const shortDay = (day: string) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

/** Admins, while Slack waits for a command: send or ignore the held messages. */
export function SlackHeldButton({ state }: { state: WorkspaceState }) {
  const count = state.slackHeld ?? 0;
  if (state.user.role !== "admin" || count === 0) return null;
  return (
    <button
      type="button"
      id="slack-held"
      className="slack-held"
      onClick={() => openDialog(<HeldDialog />)}
      title="Slack messages waiting for your command"
    >
      Send Slack msg <span className="slack-held-count">{count}</span>
    </button>
  );
}

function HeldDialog() {
  const [items, setItems] = useState<HeldMessage[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ items: HeldMessage[] }>("/notifications/held")
      .then((r) => setItems(r.items))
      .catch((e: Error) => notice(e.message));
  }, []);
  async function act(action: "send" | "ignore") {
    if (!items) return;
    setBusy(true);
    // Only the messages shown here, so anything new that arrives meanwhile still waits.
    const ok = await mutate("notifications/release", {
      action,
      ids: items.map((i) => i.id),
    });
    setBusy(false);
    if (ok) {
      closeDialog();
      notice(
        action === "send"
          ? `Sending ${items.length} Slack message${items.length === 1 ? "" : "s"}.`
          : `Ignored ${items.length} Slack message${items.length === 1 ? "" : "s"}.`,
      );
    }
  }
  return (
    <div className="held-dialog">
      <h2>Slack messages waiting</h2>
      <p>
        These task changes haven’t been sent yet. Send them now, or ignore them
        so they’re never sent.
      </p>
      <div className="held-list" aria-live="polite">
        {items === null ? (
          <div className="empty">Loading…</div>
        ) : items.length === 0 ? (
          <div className="empty">Nothing is waiting.</div>
        ) : (
          items.map((m) => (
            <div key={m.id} className="held-row">
              <strong>{m.name}</strong>
              <small>
                {shortDay(m.day)} ·{" "}
                {m.oldValue ? <s>{m.oldValue}</s> : "nothing"} →{" "}
                {m.newValue || "nothing"}
              </small>
            </div>
          ))
        )}
      </div>
      <div className="actions">
        <button type="button" onClick={() => closeDialog()} disabled={busy}>
          Cancel
        </button>
        <span className="spacer"></span>
        <button
          type="button"
          onClick={() => act("ignore")}
          disabled={busy || !items?.length}
        >
          Ignore
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => act("send")}
          disabled={busy || !items?.length}
        >
          Send
        </button>
      </div>
    </div>
  );
}
