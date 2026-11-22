"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Select } from "@/components/select";
import { closeDialog, openDialog } from "@/lib/dialogs";
import { currentState, mutate, notice } from "@/lib/mutations";
import type { Member } from "@/lib/types";
import { openMemberForm, teamLabel } from "./forms";
import { getView, setView } from "./view-state";

export function openPeoplePicker() {
  openDialog(<PeoplePicker />);
}

type Transfer = { people: Member[]; targetId: number };

function PeoplePicker() {
  const state = currentState()!;
  const [target, setTarget] = useState(
    () =>
      state.teams.find((t) => t.section === getView().section)?.id ||
      state.teams[0]?.id,
  );
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const results = state.members.filter(
    (m) =>
      (!source || m.section === source) &&
      [m.name, m.email]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const visibleIds = new Set(results.map((m) => m.id)),
    hidden = [...selected].filter((id) => !visibleIds.has(id)).length;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!selected.size) return;
    const people = state.members.filter(
      (m) => selected.has(m.id) && m.teamId !== target,
    );
    if (!people.length) {
      notice("Selected people are already in this category.");
      return;
    }
    setTransfer({ people, targetId: target });
  }

  async function confirm(action: "copy" | "move") {
    const t = transfer!;
    setTransfer(null);
    setBusy(true);
    if (
      await mutate(`members/${action}`, {
        ids: t.people.map((m) => m.id),
        teamId: t.targetId,
      })
    ) {
      const section = currentState()?.teams.find(
        (team) => team.id === t.targetId,
      )?.section;
      setView({ section: section ?? "All teams", query: "" });
      closeDialog();
    } else setBusy(false);
  }

  return (
    <>
      <h2>Add people</h2>
      <form id="people-form" onSubmit={submit}>
        <label>
          Add to category
          <Select
            id="people-category"
            label="Add to category"
            value={String(target)}
            onChange={(v) => setTarget(Number(v))}
            disabled={busy}
            options={state.teams.map((t) => ({
              value: String(t.id),
              label: teamLabel(t),
            }))}
          />
        </label>
        <label>
          Import from specialization
          <Select
            id="people-source"
            label="Import from specialization"
            value={source}
            onChange={setSource}
            disabled={busy}
            options={[
              { value: "", label: "All specializations" },
              ...state.sections.map((s) => ({ value: s, label: s })),
            ]}
          />
        </label>
        <label>
          Search people
          <input
            id="people-search"
            type="search"
            placeholder="Name or email"
            autoComplete="off"
            autoFocus
            disabled={busy}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="people-select-toolbar">
          <span id="people-count" role="status">
            {selected.size} selected
            {hidden ? ` (${hidden} in other results)` : ""}
          </span>
          <button
            id="select-visible"
            type="button"
            disabled={busy}
            onClick={() =>
              setSelected(new Set([...selected, ...results.map((m) => m.id)]))
            }
          >
            Select results
          </button>
          <button
            id="clear-selection"
            type="button"
            disabled={busy}
            onClick={() => setSelected(new Set())}
          >
            Clear
          </button>
        </div>
        <div id="people-results" className="people-results">
          {results.length ? (
            results.map((m) => (
              <label className="people-option" key={m.id}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selected.has(m.id)}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(m.id);
                    else next.delete(m.id);
                    setSelected(next);
                  }}
                />
                <span>
                  <strong>{m.name}</strong>
                  <small>
                    {m.email || "No email"} · {m.section}
                  </small>
                </span>
                {m.teamId === target ? <small>Already here</small> : null}
              </label>
            ))
          ) : (
            <p className="empty">
              No matching people. Use New member to add someone.
            </p>
          )}
        </div>
        <div className="actions">
          <button
            type="button"
            id="new-member"
            disabled={busy}
            onClick={() => {
              closeDialog();
              openMemberForm({ teamId: target });
            }}
          >
            ＋ New member
          </button>
          <span className="spacer"></span>
          <button
            type="button"
            id="people-cancel"
            disabled={busy}
            onClick={closeDialog}
          >
            Cancel
          </button>
          <button
            className="primary"
            id="add-selected"
            disabled={!selected.size || busy}
          >
            {selected.size
              ? `Add ${selected.size} ${selected.size === 1 ? "person" : "people"}`
              : "Add selected"}
          </button>
        </div>
      </form>
      {transfer && (
        <TransferDialog
          transfer={transfer}
          onDone={(action) => (action ? confirm(action) : setTransfer(null))}
        />
      )}
    </>
  );
}

function TransferDialog({
  transfer,
  onDone,
}: {
  transfer: Transfer;
  onDone: (action: "copy" | "move" | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copy, setCopy] = useState(true);
  const result = useRef<"copy" | "move" | null>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const state = currentState()!;
  const destination =
    state.teams.find((t) => t.id === transfer.targetId)?.name || "";
  const { people } = transfer;
  return (
    <dialog
      ref={ref}
      className="transfer-dialog"
      aria-labelledby="transfer-title"
      onClose={() => onDone(result.current)}
    >
      <h2 id="transfer-title">Copy or move existing members?</h2>
      <p>
        Add {people.length === 1 ? people[0].name : `${people.length} members`}{" "}
        to <strong>{destination}</strong>.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          result.current = copy ? "copy" : "move";
          ref.current?.close();
        }}
      >
        <fieldset className="people-transfer">
          <legend>What happens to the previous section?</legend>
          <label>
            <input
              type="radio"
              name="transfer"
              value="copy"
              checked={copy}
              onChange={() => setCopy(true)}
            />{" "}
            Copy — keep them in their previous section
          </label>
          <label>
            <input
              type="radio"
              name="transfer"
              value="move"
              checked={!copy}
              onChange={() => setCopy(false)}
            />{" "}
            Move — remove them from their previous section
          </label>
          <p id="transfer-help">
            {copy
              ? "Copies include current tasks and priorities. Each copy can be edited separately."
              : "Selected people leave their previous section. Their tasks and priorities move with them."}
          </p>
        </fieldset>
        <div className="actions">
          <button type="button" onClick={() => ref.current?.close()}>
            Back
          </button>
          <button className="primary">
            {copy ? "Copy members" : "Move members"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
