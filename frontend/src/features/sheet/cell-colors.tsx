import type { CellColorKey, WorkspaceSettings } from "@/lib/types";

const SELECTORS: Record<CellColorKey, string> = {
  // Priority cells keep their own look (built-in or the priority colour).
  assigned: ".cell.cell-assigned:not(.priority-cell)",
  empty: ".cell.cell-empty",
  priority: ".cell.priority-cell",
  leave: ".cell.cell-leave",
  locked: ".cell.before-join",
};
// Later rules win: leave over priority over a plain task, as on the sheet today.
const ORDER: CellColorKey[] = [
  "assigned",
  "empty",
  "priority",
  "leave",
  "locked",
];
const HEX = /^#[0-9a-f]{6}$/i;

/** CSS for the workspace's cell colours. One colour per state, softened per theme so the
 *  same choice reads well on dark and light. Unset ("") keeps the built-in look. */
export function cellColorCss(colors: WorkspaceSettings["colors"] | undefined) {
  if (!colors) return "";
  const rules: string[] = [];
  for (const key of ORDER) {
    const color = colors[key];
    if (!color || !HEX.test(color)) continue;
    const sel = SELECTORS[key];
    const [dark, light] =
      key === "locked"
        ? [
            `color-mix(in srgb, ${color} 22%, #0f0f0f)`,
            `color-mix(in srgb, ${color} 26%, #fff)`,
          ]
        : [
            `color-mix(in srgb, ${color} 15%, transparent)`,
            `color-mix(in srgb, ${color} 16%, #fff)`,
          ];
    const bar = key === "priority" ? `;box-shadow:inset 3px 0 ${color}` : "";
    rules.push(`[data-theme="dark"] ${sel}{background:${dark}${bar}}`);
    rules.push(`[data-theme="light"] ${sel}{background:${light}${bar}}`);
  }
  if (!rules.length) return "";
  // The fill-drag preview stays visible over any tint.
  rules.push(
    `[data-theme="dark"] .cell.fill-preview.fill-preview{background:#7a7a7a2a}`,
    `[data-theme="light"] .cell.fill-preview.fill-preview{background:#e4e4e4}`,
  );
  return rules.join("\n");
}

/** Rendered with the page on the server, so the colours are right from the first paint. */
export function CellColorStyle({ settings }: { settings?: WorkspaceSettings }) {
  const css = cellColorCss(settings?.colors);
  return css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null;
}
