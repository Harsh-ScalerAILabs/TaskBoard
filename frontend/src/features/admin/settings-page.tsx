"use client";

import { useEffect, useRef, useState } from "react";
import { Select, type SelectOption } from "@/components/select";
import { TimePicker } from "@/components/time-picker";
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
  const save = (patch: Partial<WorkspaceSettings>) => mutate("settings", patch);
  return (
    <main className="sheet admin-page settings-page">
      <header className="page-head">
        <h1>Settings</h1>
        <span className="spacer"></span>
      </header>

      {/* Two columns on wide screens: appearance and sheet left, rules right. */}
      <div className="settings-grid">
        <div className="settings-col">
          {/* Keyed by the saved colours: a save from anywhere resets the draft. */}
          <ColorSection
            key={JSON.stringify(settings.colors)}
            settings={settings}
          />

          <section className="settings-group" aria-labelledby="settings-sheet">
            <h2 id="settings-sheet">Sheet</h2>
            <SelectRow
              id="week-start"
              label="Week starts on"
              value={settings.weekStart}
              options={[
                { value: "monday", label: "Monday" },
                { value: "sunday", label: "Sunday" },
              ]}
              onChange={(v) =>
                save({ weekStart: v as WorkspaceSettings["weekStart"] })
              }
            />
            <SelectRow
              id="default-days"
              label="Default number of days"
              value={String(settings.defaultDays)}
              options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({
                value: String(n),
                label: `${n} day${n === 1 ? "" : "s"}`,
              }))}
              onChange={(v) => save({ defaultDays: Number(v) })}
            />
            <SelectRow
              id="row-height"
              label="Row height"
              value={settings.rowHeight}
              options={[
                { value: "compact", label: "Compact" },
                { value: "comfortable", label: "Comfortable" },
                { value: "spacious", label: "Spacious" },
              ]}
              onChange={(v) =>
                save({ rowHeight: v as WorkspaceSettings["rowHeight"] })
              }
            />
            <SwitchRow
              id="showWeekends"
              label="Show weekends"
              on={settings.showWeekends}
              onChange={(on) => save({ showWeekends: on })}
            />
            <SwitchRow
              id="groupByDefault"
              label="Group matching tasks by default"
              on={settings.groupByDefault}
              onChange={(on) => save({ groupByDefault: on })}
            />
          </section>
        </div>
        <div className="settings-col">
          <section
            className="settings-group"
            aria-labelledby="settings-editing"
          >
            <h2 id="settings-editing">Editing</h2>
            <SwitchRow
              id="editorsCanBold"
              label="Allow category editors to bold names"
              on={settings.editorsCanBold}
              onChange={(on) => save({ editorsCanBold: on })}
            />
            <SwitchRow
              id="lockPastWeeks"
              label="Lock past weeks"
              on={settings.lockPastWeeks}
              onChange={(on) => save({ lockPastWeeks: on })}
            />
            <SwitchRow
              id="priorityNeedsTask"
              label="Require a task before priority"
              on={settings.priorityNeedsTask}
              onChange={(on) => save({ priorityNeedsTask: on })}
            />
          </section>

          <section
            className="settings-group"
            aria-labelledby="settings-display"
          >
            <h2 id="settings-display">Display</h2>
            <SwitchRow
              id="showTaskCount"
              label="Show task count per person"
              on={settings.showTaskCount}
              onChange={(on) => save({ showTaskCount: on })}
            />
            <SwitchRow
              id="highlightToday"
              label="Highlight today"
              on={settings.highlightToday}
              onChange={(on) => save({ highlightToday: on })}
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
            <SwitchRow
              id="notifyCleared"
              label="Notify for cleared tasks"
              on={settings.notifyCleared}
              onChange={(on) => save({ notifyCleared: on })}
            />
            <SwitchRow
              id="notifyPriorityOnly"
              label="Notify for priority-only changes"
              on={settings.notifyPriorityOnly}
              onChange={(on) => save({ notifyPriorityOnly: on })}
            />
            <SwitchRow
              id="slackLink"
              label="Include “Open TaskBoard” link"
              on={settings.slackLink}
              onChange={(on) => save({ slackLink: on })}
            />
            <QuietHours
              key={JSON.stringify(settings.quietHours)}
              value={settings.quietHours}
            />
          </section>
        </div>
      </div>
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

/** A label with a dropdown that saves on change. */
function SelectRow({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="settings-row">
      <div>
        <strong id={`${id}-label`}>{label}</strong>
      </div>
      <div className="settings-select">
        <Select
          id={id}
          label={label}
          value={value}
          options={options}
          disabled={busy}
          onChange={async (v) => {
            if (v === value) return;
            setBusy(true);
            await onChange(v);
            setBusy(false);
          }}
        />
      </div>
    </div>
  );
}

/** Quiet hours: a switch plus the working window; times save with the Save button. */
function QuietHours({ value }: { value: WorkspaceSettings["quietHours"] }) {
  const [start, setStart] = useState(value.start);
  const [end, setEnd] = useState(value.end);
  const [busy, setBusy] = useState(false);
  const changed = start !== value.start || end !== value.end;
  async function save(patch: Partial<WorkspaceSettings["quietHours"]>) {
    setBusy(true);
    await mutate("settings", { quietHours: patch });
    setBusy(false);
  }
  return (
    <>
      <div className="settings-row">
        <div>
          <strong id="quiet-hours-label">Quiet hours</strong>
        </div>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={value.enabled}
          aria-labelledby="quiet-hours-label"
          disabled={busy}
          onClick={() => save({ enabled: !value.enabled })}
        >
          <span className="switch-knob" aria-hidden="true"></span>
          <span className="switch-text">{value.enabled ? "Yes" : "No"}</span>
        </button>
      </div>
      {value.enabled && (
        <form
          className="settings-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) save({ start, end });
          }}
        >
          <div>
            <strong>Send only between</strong>
          </div>
          <TimePicker
            label="Start of working hours"
            value={start}
            onChange={setStart}
          />
          <span className="settings-to">and</span>
          <TimePicker
            label="End of working hours"
            value={end}
            onChange={setEnd}
          />
          <button type="submit" className="primary" disabled={!changed || busy}>
            Save
          </button>
        </form>
      )}
    </>
  );
}
