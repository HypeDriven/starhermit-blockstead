// localization-runtime:attached
import { setLocalizedStyles as __l10nStyles } from "./l10n/font.ts";
// The look of the menus and HUD: the browser build's style sheet, rewritten
// class-based in tools/ui-style.css and converted once with `starhermit css`
// into assets/ui-style.json (`npm run css`), registered at start with the
// theme the runtime's own widgets (checkboxes, selects, scroll bars) fall
// back to. The browser build's body classes that swapped the palette are
// token sets here: high contrast (the runtime's accessibility option) and
// the game's high-visibility palette.
import { files } from "starhermit:engine";
import * as ui from "starhermit:ui";

export const COLORS = {
  bg: "#0b1420", panel: "#101c2a", panel2: "#1a2a3c", ink: "#eef2f6", dim: "#b9c4cf",
  accent: "#3b82f6", danger: "#b91c1c", ok: "#7cfc9a", focus: "#ffd27a", hover: "#24374d",
};
type Tokens = Record<string, string>;
let base: Tokens = {};

export function initStyles(): void {
  const css = files.readJson("assets/ui-style.json") as unknown as ui.CssStyles;
  base = { ...(css.tokens as Tokens) };
  ui.setTheme({
    fontSize: 16, smallSize: 13, headingSize: 24, padding: 8, spacing: 8, radius: 12,
    text: COLORS.ink, muted: COLORS.dim, panel: COLORS.panel, control: COLORS.panel2, hovered: COLORS.hover,
    pressed: COLORS.hover, field: COLORS.panel2, accent: COLORS.accent, focus: COLORS.focus, outline: "#05090e",
  });
  ui.setTokens(css.tokens);
  ui.setAnimations(css.animations);
  __l10nStyles({
    ...css.styles,
    ".goal-done": {
      background: "#7cfc9a26",
      border: { width: 1, color: "#7cfc9a73", style: "solid" },
      radius: 8,
      padding: { top: 5, end: 9, bottom: 5, start: 9 },
      text: { color: "#b6f7c8", size: 14.4 },
    },
    ".btn-gather-cta": {
      background: "#2d5a9e",
      border: { width: 2, color: "$gold", style: "solid" },
      text: { color: "#ffffff", weight: "700" },
      hovered: { background: "#3b72c4" },
    },
    ".hotkey": {
      text: { color: "$ink-dim", size: 11.5, weight: "700" },
    },
    ".hud-par": {
      text: { color: "$gold", size: 14.4, weight: "600" },
    },
    ".score-preview": {
      background: "#14243be8",
      border: { width: 1, color: "#ffd27a88", style: "solid" },
      radius: 12,
      padding: { top: 6, end: 12, bottom: 6, start: 12 },
      text: { color: "$gold", size: 14.4, weight: "700", align: "center" },
    },
    label: { text: { color: "$ink" } },
    paragraph: { text: { color: "$ink" } },
    checkbox: {
      text: { color: "$ink" }, minHeight: 36,
      parts: { box: { background: "#14202f", border: { width: 1, color: "$ink-dim" }, radius: 4 }, mark: { background: "$accent" } },
    },
    scrollArea: { parts: { bar: { background: "$ink-dim", radius: 4 } } },
  });
}

let paletteKey = "";
/** The palette tokens: high contrast (black panels, white ink and borders,
 * cyan focus), the high-visibility palette (stronger accent and focus), else
 * the sheet's. */
export function applyPalette(highContrast: boolean, highVisibility: boolean): void {
  const key = `${highContrast}:${highVisibility}`;
  if (key === paletteKey) return;
  paletteKey = key;
  const tokens: Tokens = { ...base };
  if (highContrast) {
    Object.assign(tokens, {
      bg: "#000000", panel: "rgba(0, 0, 0, 0.92)", "panel-solid": "#000000", hud: "rgba(0, 0, 0, 0.88)",
      ink: "#ffffff", "ink-dim": "#e0e0e0", line: "#ffffff", focus: "#00e5ff",
    });
  }
  if (highVisibility) Object.assign(tokens, { accent: "#2563eb", gold: "#ffd60a", ok: "#4dd0e1", focus: "#00e5ff" });
  ui.setTokens(tokens);
}
