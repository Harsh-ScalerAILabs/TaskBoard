"use client";

import { useEffect, useRef, useState } from "react";
import { CellColorStyle } from "@/features/sheet/cell-colors";
import { mutate } from "@/lib/mutations";
import type { CellColorKey, WorkspaceSettings } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

const COLOR_ROWS: [CellColorKey, string, string][] = [
  ["empty", "Empty", "cell-empty"],
  ["assigned", "Has a task", "cell-assigned"],
  ["priority", "Priority", "priority-cell cell-assigned"],
  ["leave", "Leave", "cell-leave"],
  ["locked", "Before join date", "before-join"],
];
// What the picker opens on when a state still has its built-in look.
const PICKER_START: Record<CellColorKey, string> = {
  empty: "#facc15",
  assigned: "#60a5fa",
  priority: "#a78bfa",
  leave: "#f87171",
  locked: "#6b7280",
};
const SAMPLE: Record<CellColorKey, string> = {
  empty: "—",
  assigned: "AWS",
  priority: "Release",
  leave: "Leave",
  locked: "",
};

/** Workspace settings for admins: grouped rows, each a label with its control. */
export function SettingsPage() {
  const state = useWorkspace();
  const settings = state.settings;
  const immediate = (state.slackMode ?? "immediate") === "immediate";
  if (!settings) return null;
  return (
    <main className="sheet admin-page settings-page">
      <header className="page-head">
        <h1>Settings</h1>
        <span className="spacer"></span>
      </header>

      {/* Keyed by the saved colours: a save from anywhere resets the draft. */}
      <ColorSection key={JSON.stringify(settings.colors)} settings={settings} />

      <section className="settings-group" aria-labelledby="settings-sheet">
        <h2 id="settings-sheet">Sheet</h2>
        <LeaveWords
          key={settings.leaveWords.join(",")}
          words={settings.leaveWords}
        />
        <SwitchRow
          id="show-weekends"
          label="Show weekends"
          on={settings.showWeekends}
          onChange={(on) => mutate("settings", { showWeekends: on })}
        />
        <SwitchRow
          id="group-default"
          label="Group matching tasks by default"
          on={settings.groupByDefault}
          onChange={(on) => mutate("settings", { groupByDefault: on })}
        />
      </section>

      <section className="settings-group" aria-labelledby="settings-slack">
        <h2 id="settings-slack">Slack</h2>
        <SwitchRow
          id="slack-immediate"
          label="Send Slack messages immediately"
          on={immediate}
          onChange={(on) =>
            mutate("settings/slack", { mode: on ? "immediate" : "command" })
          }
        />
      </section>
    </main>
  );
}

/** Cell colours: preview live while the picker is open, save when it closes. */
function ColorSection({ settings }: { settings: WorkspaceSettings }) {
  const [draft, setDraft] = useState(settings.colors);
  const preview: WorkspaceSettings = { ...settings, colors: draft };
  const saveColor = (key: CellColorKey, color: string) =>
    mutate("settings", { colors: { [key]: color } });
  return (
    <>
      <CellColorStyle settings={preview} />
      <section className="settings-group" aria-labelledby="settings-colors">
        <h2 id="settings-colors">Cell colours</h2>
        {COLOR_ROWS.map(([key, label, classes]) => (
          <div className="settings-row" key={key}>
            <div>
              <strong id={`color-${key}`}>{label}</strong>
            </div>
            <div
              className={`cell ${classes} settings-swatch`}
              aria-hidden="true"
            >
              {SAMPLE[key]}
            </div>
            <ColorPicker
              labelledBy={`color-${key}`}
              value={draft[key] || PICKER_START[key]}
              onPreview={(color) => setDraft((d) => ({ ...d, [key]: color }))}
              onSave={(color) => saveColor(key, color)}
            />
            <button
              type="button"
              className="settings-reset"
              disabled={!settings.colors[key] && !draft[key]}
              onClick={() => {
                setDraft((d) => ({ ...d, [key]: "" }));
                saveColor(key, "");
              }}
            >
              Reset
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

/** A colour input that previews while dragging and saves once, when the picker closes. */
function ColorPicker({
  labelledBy,
  value,
  onPreview,
  onSave,
}: {
  labelledBy: string;
  value: string;
  onPreview: (color: string) => void;
  onSave: (color: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const save = useRef(onSave);
  useEffect(() => {
    save.current = onSave;
  });
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    // The native change event fires once, when the choice is committed.
    const committed = () => save.current(input.value.toLowerCase());
    input.addEventListener("change", committed);
    return () => input.removeEventListener("change", committed);
  }, []);
  return (
    <input
      ref={ref}
      type="color"
      className="settings-color"
      aria-labelledby={labelledBy}
      value={value}
      onInput={(e) => onPreview(e.currentTarget.value.toLowerCase())}
      onChange={() => {}}
    />
  );
}

function SwitchRow({
  id,
  label,
  on,
  onChange,
}: {
  id: string;
  label: string;
  on: boolean;
  onChange: (on: boolean) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="settings-row">
      <div>
        <strong id={`${id}-label`}>{label}</strong>
      </div>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onChange(!on);
          setBusy(false);
        }}
      >
        <span className="switch-knob" aria-hidden="true"></span>
        <span className="switch-text">{on ? "Yes" : "No"}</span>
      </button>
    </div>
  );
}

/** Comma-separated words that mark a cell as leave. */
function LeaveWords({ words }: { words: string[] }) {
  const saved = words.join(", ");
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const changed = text.trim() !== saved;
  async function save() {
    const list = text
      .split(",")
      .map((w) => w.trim())
      .filter(Boolean);
    setBusy(true);
    await mutate("settings", { leaveWords: list });
    setBusy(false);
  }
  return (
    <form
      className="settings-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) save();
      }}
    >
      <div>
        <strong id="leave-words-label">Leave words</strong>
      </div>
      <input
        className="settings-text"
        aria-labelledby="leave-words-label"
        value={text}
        maxLength={400}
        placeholder="leave, OOO, sick"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="primary" disabled={!changed || busy}>
        Save
      </button>
    </form>
  );
}
