import { bindings } from "starhermit:input";
import { localizedStyle as __l10nStyle } from "./l10n/font.ts";
// localization-runtime:attached
import { openLocalizedOptions as __l10nOptions } from "./l10n/menu.ts";
// The browser build's DOM shell (index.html + js/ui.js + css/style.css) as
// starhermit:ui, built every frame: the round's HUD (the top status bar with
// Pause, the stage name, clock, score and moves; the goals card; the block
// tray with Gather and Remove; the actions tray with Undo, Hint, Skip, Fit
// and Top; the guidance line, the lesson banner, the toast, the caption line
// and the optional text board) and every screen (title over the turning
// showcase valley, modes, setup, Journey, Learn, pause, results, settings,
// help, profile, scores). The browser's media queries are layouts picked by
// the window's logical size: wide (≥ 1024 px: goals rail top-left, actions
// column top-right, tray bottom-centre), compact (640–1023 px: goals
// top-right, actions bottom-right), portrait phone (< 640 px: goals as a
// wrapped chip row under the top bar, the tray over the actions row at the
// bottom) and landscape phone (≤ 540 px tall: goals rail left, actions
// column right); left-handed mirrors the trays. The valley is framed into
// what the HUD leaves (render.setFreeRect). The emoji icons on the tool
// buttons (⛏ 🧨 ↩ 💡 ⏩ 📷 🔳 ⏸) are not in the runtime's fonts: the buttons
// show their text labels, and the block tray a drawn colour swatch per block.
// The browser build's DOM shell (index.html + js/ui.js + css/style.css) as
// starhermit:ui, built every frame: the round's HUD (the top status bar with
// Pause, the stage name, clock, score and moves; the goals card; the block
// tray with Gather and Remove; the actions tray with Undo, Hint, Skip, Fit
// and Top; the guidance line, the lesson banner, the toast, the caption line
// and the optional text board) and every screen (title over the turning
// showcase valley, modes, setup, Journey, Learn, pause, results, settings,
// help, profile, scores). The browser's media queries are layouts picked by
// the window's logical size: wide (≥ 1024 px: goals rail top-left, actions
// column top-right, tray bottom-centre), compact (640–1023 px: goals
// top-right, actions bottom-right), portrait phone (< 640 px: goals as a
// wrapped chip row under the top bar, the tray over the actions row at the
// bottom) and landscape phone (≤ 540 px tall: goals rail left, actions
// column right); left-handed mirrors the trays. The valley is framed into
// what the HUD leaves (render.setFreeRect). The emoji icons on the tool
// buttons (⛏ 🧨 ↩ 💡 ⏩ 📷 🔳 ⏸) are not in the runtime's fonts: the buttons
// show their text labels, and the block tray a drawn colour swatch per block.
import { clipboard, frame } from "starhermit:engine";
import * as ui from "starhermit:ui";
import { requestSignIn } from "starhermit:platform";
import { TextureLoader, type Texture } from "starhermit:scene";
import { Content, Rules, Session, Store, type Block, type State } from "./classic.ts";
import { I18n, t, tx } from "./i18n.ts";
import * as platform from "./platform.ts";
import * as render from "./render.ts";
import { roomName, sameTool, terrainText, toolChoices, toolDetail, toolLabel, type ToolCommand } from "./settlement.ts";
import {
  app, back, blockPoints, currentScreen, doHint, doUndo, eraseAll, fmtClock, gather, gatherYieldText, goalsView, guestLabel, hasSnapshot,
  keyName, leaveRound, legalCells, lessonProgress, movesText, nextStage, onMirrorCell, pauseRound, play, quitLesson, readyRoomTool,
  restartRound, resumeRound, round, selectBlock, selectMode, selectTheme, settings, setupOption, showScreen, skip,
  selectSettlementTool, settlementSetup, startLesson, startRound, startSetupRound, toggleRemove, utcDate, type ScreenName,
} from "./main.ts";

// ------------------------------------------------------------------ layout
type Mode = "wide" | "compact" | "phone" | "land";
interface Layout { lw: number; lh: number; sc: number; mode: Mode; ox: number; oy: number }
function layoutNow(): Layout {
  const v = ui.viewport!();
  const lw = Math.max(1, v.width), lh = Math.max(1, v.height), sc = v.scale;
  const mode: Mode = lw > lh && lh <= 540 && lw <= 959 ? "land" : lw < 640 ? "phone" : lw >= 1024 ? "wide" : "compact";
  return { lw, lh, sc, mode, ox: v.x, oy: v.y };
}
const lastHeight = new Map<string, number>();
const lastWidth = new Map<string, number>();

function textWidth(text: string, style: string | readonly string[], kind?: "button"): number {
  return ui.measureText(text, { ...(kind ? { kind } : {}), style: typeof style === "string" ? style : [...style] }).width / ui.preferences().scale;
}
const buttonWidth = (text: string, style: readonly string[]): number => textWidth(text, style, "button") + 2;

interface Btn { id: string; text: string; style?: string[]; disabled?: boolean; selected?: boolean; act: () => void }
const PLAIN = ["btn"];
/** A button `width` wide (null: its text's); a label too long for it wraps inside. */
function button(b: Btn, width: number | null = null): void {
  const style = b.style ?? PLAIN;
  const opts: ui.ButtonOptions = {};
  if (b.disabled) opts.disabled = true;
  if (b.selected != null) opts.selected = b.selected;
  const s: ui.Style = width != null ? { width } : {};
  if (width != null && buttonWidth(b.text, style) > width) {
    const inner = width - 34;
    const bold = style.includes("btn-primary");
    opts.content = () => { ui.paragraph(b.text, inner, bold ? { weight: "700" } : {}); };
  }
  if (ui.style(...__l10nStyle(style), __l10nStyle(s)).id(b.id).button(b.text, opts)) b.act();
}
/** Buttons at their own widths in rows that wrap at `width` (CSS flex-wrap). */
function flow(label: string, list: Btn[], width: number, align: "start" | "center" = "start", gap = 10): void {
  ui.row(label, () => {
    for (const b of list) button(b, buttonWidth(b.text, b.style ?? PLAIN) > width ? width : null);
  }, { wrap: true, width, gap, justify: align, align: "center" });
}
/** Text up to `width` wide: one label when it fits, else a paragraph. */
function para(text: string, width: number, cls?: string, id?: string, center = false): void {
  if (!text) return;
  const styles: (string | ui.Style)[] = cls ? [cls] : [];
  if (center) styles.push({ text: { align: "center" } });
  let u = ui.style(...__l10nStyle(styles));
  if (id) u = u.id(id);
  if (ui.measureText(text, { style: styles }).width / ui.preferences().scale <= width) u.label(text);
  else u.paragraph(text, width);
}
function heading(text: string, cls = "h2", w?: number): void {
  const styles = cls === "h2" && layoutNow().lw < 640 ? [cls, "h2-compact"] : [cls];
  if (w != null && textWidth(text, styles) > w) ui.style(...__l10nStyle(styles)).paragraph(text, w);
  else ui.style(...__l10nStyle(styles)).heading(text);
}

/** A full-window screen: a panel (or the title card) centred, scrolling from
 * the top when taller than the window; overlays dim what is under them. */
function screen(key: string, L: Layout, build: (inner: number) => void, opts: { width?: number; overlay?: boolean; card?: string; spacing?: number; align?: "start" | "center" } = {}): void {
  const pad = L.mode === "phone" || L.lh < 600 ? 14 : 22;
  const width = Math.min(L.lw - 24, opts.width ?? 680);
  const inner = width - 2 * pad - 2;
  const avail = L.lh - 24;
  const h = lastHeight.get(key) ?? 0;
  ui.place(`scr-${key}`, "top-start", () => {
    const body = (): void => {
      const r = ui.column(`${key}-panel`, () => {
        ui.column(`${key}-body`, () => build(inner), { width: inner, spacing: opts.spacing ?? 12, align: opts.align ?? "start" });
      }, { style: opts.card ?? "panel", width, padding: pad, align: "center" });
      lastHeight.set(key, r.height / L.sc);
    };
    if (h > avail) ui.scrollArea(`${key}-scroll`, { width: Math.min(L.lw - 8, width + 16), height: avail }, body);
    else ui.column(`${key}-center`, body, { width: L.lw - 24, height: avail, justify: "center", align: "center" });
  }, { style: opts.overlay ? "overlay" : "screen", width: L.lw, height: L.lh, align: "center" });
}
const backBtn = (id: string): Btn => ({ id, text: t("btn.back"), style: ["btn", "btn-ghost"], act: back });

// ------------------------------------------------------------------ art
let keyArt: Texture | null = null, winArt: Texture | null = null, loseArt: Texture | null = null;
export function loadArt(): void {
  const loader = new TextureLoader();
  // Missing art never breaks a screen: it is left out.
  loader.loadAsync("assets/key-art.webp").then((tex) => { keyArt = tex; }, () => undefined);
  loader.loadAsync("assets/results-win.webp").then((tex) => { winArt = tex; }, () => undefined);
  loader.loadAsync("assets/results-lose.webp").then((tex) => { loseArt = tex; }, () => undefined);
}
/** An illustration on a meadow-green backing (the web runtime may not draw
 * package images in ui beside a scene: the backing keeps the space calm). */
function art(tex: Texture | null, key: string, cls: string, width: number, height: number): void {
  if (!tex || tex.width <= 0) return;
  const aspect = tex.width / Math.max(1, tex.height);
  const w = Math.min(width, height * aspect), h = w / aspect;
  ui.stack(`${key}-art`, () => { ui.style(__l10nStyle(cls)).image("", tex, { width: w, height: h }); }, { style: "art-bg", width: w, height: h });
}

// ------------------------------------------------------------------ the frame
function firstLabel(name: ScreenName): string | null {
  switch (name) {
    case "title": return hasSnapshot() ? t("btn.resumeRound") : t("btn.play");
    case "modes": return t("mode.learn");
    case "setup": return t("btn.start");
    case "journey": return t("jcell.aria", { n: 1, name: I18n.cfgName(Content.JOURNEY[0]) }) + t("jcell.stars", { s: platform.progress.journeyStars[Content.JOURNEY[0]!.id] ?? 0 });
    case "learn": {
      const l = Content.tutorialLessons()[0]!;
      return (platform.progress.tutorialDone[l.id] ? "✓ " : "") + I18n.lessonView(l).title;
    }
    case "pause": return t("btn.resume");
    case "results": return null;
    case "settings": case "help": return t("btn.done");
    case "profile": case "leaderboard": case "settlement": case "settlement-tools": return t("btn.back");
  }
}

function drawScreensImmediate(): void {
  const L = layoutNow();
  const top = currentScreen();
  if (app.focusNext && top && frame().frame - app.openedFrame >= 2) {
    const first = firstLabel(top);
    if (first) ui.setFocus(first);
    app.focusNext = false;
  }
  const s = round.state;
  if (s && (round.phase === "active" || round.phase === "paused") && !top) hud(L, s);
  else render.setFreeRect({ l: 0, t: 0, r: 1, b: 1 }, frame().width, frame().height);
  if (top) {
    switch (top) {
      case "title": titleScreen(L); break;
      case "modes": modesScreen(L); break;
      case "setup": setupScreen(L); break;
      case "journey": journeyScreen(L); break;
      case "settlement": settlementScreen(L); break;
      case "settlement-tools": settlementToolsScreen(L); break;
      case "learn": learnScreen(L); break;
      case "pause": pauseScreen(L); break;
      case "results": resultsScreen(L); break;
      case "settings": settingsScreen(L); break;
      case "help": helpScreen(L); break;
      case "profile": profileScreen(L); break;
      case "leaderboard": leaderboardScreen(L); break;
    }
  }
}
let toastH = 40;
/** The top of the bottom trays (logical, safe-area relative), last frame. */
let bottomH = 600;

// ------------------------------------------------------------------ HUD
function swatchClass(b: Block, hv: boolean): string { return (hv ? "sw-hv-" : "sw-") + b; }
const hvNow = (): boolean => ui.preferences().highContrast || settings.colorPalette === "high-visibility";

function hud(L: Layout, st: State): void {
  const cfg = st.cfg;
  const settlement = st.settlement;
  const phone = L.mode === "phone", land = L.mode === "land";
  const lefty = !!settings.leftHanded;
  // --- top status bar
  const barW = phone ? L.lw - 8 : land ? L.lw - 16 : Math.min(L.lw * 0.96, 1000);
  const pauseW = buttonWidth(t("h.pause"), ["btn", "btn-small"]);
  const name = I18n.cfgName(cfg), timer = fmtClock(round.elapsedMs), score = t("aria.score") + " " + Rules.currentScore(st), moves = movesText(st);
  const parText = cfg.par ? `(${t("r.par")} ≤${cfg.par.moves})` : "";
  const leftW = pauseW + 10 + textWidth(name, "hud-mode") + 10 + textWidth(timer, "hud-timer");
  const parW = parText ? 10 + textWidth(parText, "hud-par") : 0;
  const rightW = textWidth(score, "hud-stat") + 12 + textWidth(moves, "hud-stat") + parW;
  const innerW = barW - 24;
  const oneRow = leftW + rightW + 14 <= innerW;
  const statsRow = (): void => {
    ui.row("hud-stats", () => {
      ui.style(__l10nStyle("hud-stat")).id("hud-score").label(score);
      ui.style(__l10nStyle("hud-stat")).id("hud-moves").label(moves);
      if (parText) ui.style(__l10nStyle("hud-par")).id("hud-par").label(parText);
    }, { spacing: 10, align: "center" });
  };
  const nameRow = (rowW?: number): void => {
    ui.row("hud-left", () => {
      if (ui.style(__l10nStyle("btn"), __l10nStyle("btn-small")).id("btn-pause").button(t("h.pause"), { tooltip: t("aria.pause") })) { pauseRound(); ui.setFocus(null); }
      para(name, Math.max(60, innerW - pauseW - textWidth(timer, "hud-timer") - 30 - (oneRow ? rightW + 14 : 0)), "hud-mode", "hud-mode-name");
      ui.style(__l10nStyle("hud-timer")).id("hud-timer").label(timer);
    }, { ...(rowW != null ? { width: rowW } : {}), spacing: 10, align: "center" });
  };
  const topR = ui.place("hud-top", { anchor: "top-start", x: (L.lw - barW) / 2, y: phone || land ? 4 : 8 }, () => {
    if (oneRow) {
      const leftSlot = Math.max(120, innerW - rightW - 14);
      ui.row("hud-top-row", () => { nameRow(leftSlot); statsRow(); }, { width: innerW, spacing: 14, align: "center" });
    } else ui.column("hud-top-col", () => { nameRow(); statsRow(); }, { width: innerW, spacing: 6 });
  }, { style: "hud", width: barW });
  const topH = (phone || land ? 4 : 8) + topR.height / L.sc;

  // --- goals
  const rawGoals = goalsView(st);
  const goals = round.lesson && round.lesson.goal.event !== "win"
    ? [{
        label: I18n.lessonView(round.lesson).title,
        have: Math.min(round.lessonEvents[round.lesson.goal.event] ?? 0, round.lesson.goal.count),
        need: round.lesson.goal.count,
        done: (round.lessonEvents[round.lesson.goal.event] ?? 0) >= round.lesson.goal.count,
      }]
    : rawGoals;
  const waterStatus = settlement && cfg.settlement?.dryAfter != null
    ? settlement.dry
      ? t("settle.waterDry", { n: settlement.storedWater }, `Spring dry · Stored water: ${settlement.storedWater}`)
      : t("settle.waterStatus", { n: settlement.storedWater, turn: cfg.settlement.dryAfter },
          `Stored water: ${settlement.storedWater} · Drought after move ${cfg.settlement.dryAfter}`)
    : "";
  const selectedToolLabel = round.settlementTool ? toolLabel(round.settlementTool) : "";
  const toolStatus = selectedToolLabel ? t("settle.currentTool", { tool: selectedToolLabel }, `Tool: ${selectedToolLabel}`) : "";
  const fieldStatus = [toolStatus, waterStatus].filter(Boolean).join(" · ");
  const goalText = (g: (typeof goals)[number]): string => (g.done ? "✓ " : "○ ") + g.label + " — " + g.have + "/" + g.need;
  let goalsRect = { x: 0, y: topH, w: 0, h: 0 };
  if (phone) {
    const w = L.lw - 16;
    const y = topH + 6;
    const r = ui.place("hud-goals", { anchor: "top-start", x: 8, y }, () => {
      const rows: string[][] = [[]];
      let used = 0;
      for (const g of goals) {
        const tw = Math.min(w - 20, textWidth(goalText(g), "goal-item") + 2);
        if (rows[rows.length - 1]!.length && used + 4 + tw > w - 20) { rows.push([]); used = 0; }
        used += (rows[rows.length - 1]!.length ? 4 : 0) + tw;
        rows[rows.length - 1]!.push(goalText(g));
      }
      let k = 0;
      ui.column("goals-rows", () => rows.forEach((row, ri) => ui.row(`goals-r${ri}`, () => {
        for (const text of row) { const g = goals[k]!; para(text, w - 20, g.done ? "goal-done" : "goal-item", `goal-${k++}`); }
      }, { spacing: 4 })), { spacing: 4, width: w - 20 });
      para(fieldStatus, w - 20, "mini", "hud-settlement-status");
    }, { style: "hud", width: w });
    goalsRect = { x: 8, y, w, h: r.height / L.sc };
  } else {
    const w = L.mode === "wide" ? Math.min(L.lw * 0.24, 300) : L.mode === "compact" ? Math.min(L.lw * 0.34, 260) : Math.min(L.lw * 0.26, 200);
    const onRight = L.mode === "compact";
    const x = onRight ? L.lw - 10 - w : land ? 8 : 14;
    const y = topH + (land ? 6 : 12);
    const maxH = L.mode === "compact" ? L.lh * 0.4 : L.lh - y - 90;
    const inner = lastHeight.get("goals") ?? 0;
    const r = ui.place("hud-goals", { anchor: "top-start", x, y }, () => {
      const body = (): void => {
        const rr = ui.column("goals-body", () => {
          ui.style(__l10nStyle("hud-h")).label(round.lesson ? t("goals.title") : `${t("goals.title")} (+150)`);
          goals.forEach((g, i) => para(goalText(g), w - 24 - 18, g.done ? "goal-done" : "goal-item", `goal-${i}`));
          para(fieldStatus, w - 42, "mini", "hud-settlement-status");
        }, { spacing: 6, width: w - 24 });
        lastHeight.set("goals", rr.height / L.sc);
      };
      if (inner > maxH - 16) ui.scrollArea("goals-scroll", { width: w - 12, height: maxH - 16 }, body);
      else body();
    }, { style: "hud", width: w });
    goalsRect = { x, y, w, h: r.height / L.sc };
  }

  // --- trays
  const removeAllowed = cfg.mechanics.remove !== false;
  const canUndo = !!round.session && Session.canUndo(round.session);
  const canHint = cfg.mechanics.hint !== false && !st.terminal;
  const desktopKeys = !phone && !land;
  const anyLegalBlock = cfg.blocks.some((b) => (st.inv[b] ?? 0) > 0 && Rules.legalTargets(st, b).length > 0);
  const needSelected = !!round.selectedBlock && cfg.goals.some((g, i) => !st.goalsDone[i] && g.kind === "count" && g.type === round.selectedBlock);
  const gatherCta = Rules.checkGather(st) === null && (
    round.hintGather ||
    round.lesson?.goal.event === "gather" ||
    (!settlement && !round.removeMode && (!anyLegalBlock || (needSelected && (st.inv[round.selectedBlock!] ?? 0) === 0)))
  );
  const hv = hvNow();
  const tool = (id: string, text: string, act: () => void, opts: { disabled?: boolean; selected?: boolean; width?: number; hotkey?: string; cta?: boolean; tooltip?: string; sub?: string } = {}): void => {
    const o: ui.ButtonOptions = { disabled: !!opts.disabled };
    if (opts.selected != null) o.selected = opts.selected;
    if (opts.tooltip) o.tooltip = opts.tooltip;
    if (opts.sub) {
      o.content = () => {
        ui.column(`${id}-face`, () => {
          ui.label(text);
          ui.style(__l10nStyle("hotkey")).label(opts.sub!);
        }, { spacing: 1, align: "center", justify: "center" });
      };
    } else if (desktopKeys && opts.hotkey) {
      o.content = () => {
        ui.row(`${id}-face`, () => {
          ui.label(text);
          ui.style(__l10nStyle("hotkey")).label(opts.hotkey!);
        }, { spacing: 5, align: "center", justify: "center" });
      };
    }
    const s: ui.Style = opts.width != null ? { width: opts.width } : {};
    const cls = settlement ? "btn-small" : "btn-tool";
    const styles = opts.cta ? ["btn", cls, "btn-gather-cta"] : ["btn", cls];
    if (ui.style(...__l10nStyle(styles), __l10nStyle(settlement ? { ...s, minHeight: 44 } : s)).id(id).button(text, o)) { act(); ui.setFocus(null); }
  };
  const blockBtn = (b: Block, idx: number, width?: number): void => {
    const label = I18n.blockLabel(b) + " ×" + (st.inv[b] ?? 0);
    const pts = blockPoints(b);
    const s: ui.Style = { ...(width != null ? { width } : {}), ...(settlement ? { minHeight: 48 } : {}) };
    const hk = desktopKeys ? keyName(`block${idx + 1}`) : "";
    const clicked = ui.style(__l10nStyle("btn"), __l10nStyle(settlement ? "btn-small" : "btn-tool"), __l10nStyle(s)).id(`palette-${b}`).button(t("palette.aria", { label: I18n.blockLabel(b), n: st.inv[b] ?? 0 }), {
      selected: round.selectedBlock === b && !round.removeMode && !round.settlementTool,
      ...(pts ? { tooltip: `${I18n.blockLabel(b)} · +${pts}` } : {}),
      content: () => {
        ui.column(`palette-${b}-face`, () => {
          ui.row(`palette-${b}-top`, () => {
            ui.column(`palette-${b}-sw`, () => undefined, { style: swatchClass(b, hv), width: settlement ? 12 : 16, height: settlement ? 12 : 16 });
            if (hk) ui.style(__l10nStyle("hotkey")).label(hk);
          }, { spacing: 4, align: "center", justify: "center" });
          ui.style(__l10nStyle("stock")).label(label);
        }, { align: "center", justify: "center", spacing: 2 });
      },
    });
    if (clicked) { selectBlock(b); ui.setFocus(null); }
  };
  const blockW = (b: Block): number => Math.max(phone ? 52 : 58, textWidth(I18n.blockLabel(b) + " ×" + (st.inv[b] ?? 0), "stock") + (phone ? 14 : 26));
  const toolW = (text: string, hk?: string): number => buttonWidth(text, ["btn", settlement ? "btn-small" : "btn-tool"]) + (desktopKeys && hk ? textWidth(hk, "hotkey") + 8 : 0);
  const paletteItems: { w: number; draw: (w?: number) => void }[] = [
    ...cfg.blocks.map((b, i) => ({ w: blockW(b), draw: (w?: number) => blockBtn(b, i, w) })),
  ];
  const toolsLabel = t("settle.tools", null, "Tools");
  const openTools = (): void => showScreen("settlement-tools");
  const hkGather = keyName("gather"), hkRemove = keyName("remove"), hkUndo = keyName("undo"),
    hkHint = keyName("hint"), hkSkip = keyName("skip"), hkFit = keyName("camera"), hkTop = keyName("topdown");
  const gatherTip = gatherYieldText(st);
  const gatherItem = { w: toolW(t("btn.gather"), hkGather), draw: (w?: number) => tool("btn-gather", t("btn.gather"), gather, { ...(w != null ? { width: w } : {}), hotkey: hkGather, cta: gatherCta, tooltip: gatherTip }) };
  const removeItem = { w: toolW(t("btn.remove"), hkRemove), draw: (w?: number) => tool("btn-remove", t("btn.remove"), toggleRemove, { disabled: !removeAllowed, selected: round.removeMode, ...(w != null ? { width: w } : {}), hotkey: hkRemove, tooltip: `${t("aria.remove")} · −2` }) };
  if (settlement) {
    const choices = toolChoices(cfg);
    if (!phone && choices.length <= 4) {
      const inlineTools = choices.map((cmd) => {
        const lbl = toolLabel(cmd);
        const tid = `inline-tool-${cmd.type}-${cmd.option ?? cmd.block ?? "tile"}`;
        return {
          w: toolW(lbl),
          draw: (w?: number) => tool(tid, lbl, () => selectSettlementTool(cmd), {
            selected: sameTool(round.settlementTool, cmd), tooltip: toolDetail(cmd), ...(w != null ? { width: w } : {}),
          }),
        };
      });
      paletteItems.unshift(
        { w: toolW(toolsLabel), draw: (w) => tool("btn-settlement-tools", toolsLabel, openTools, { ...(w != null ? { width: w } : {}) }) },
        ...inlineTools,
      );
    } else {
      paletteItems.unshift({ w: toolW(toolsLabel), draw: (w) => tool("btn-settlement-tools", toolsLabel, openTools, {
        selected: !!round.settlementTool, ...(selectedToolLabel && !phone ? { sub: selectedToolLabel } : {}), ...(w != null ? { width: w } : {}),
      }) });
    }
  } else paletteItems.push(gatherItem, removeItem);
  const actionItems: { w: number; draw: (w?: number) => void }[] = [
    { w: toolW(t("btn.undo"), hkUndo), draw: (w) => tool("btn-undo", t("btn.undo"), doUndo, { disabled: !canUndo, ...(w != null ? { width: w } : {}), hotkey: hkUndo, tooltip: t("aria.undo") }) },
    { w: toolW(t("btn.hint"), hkHint), draw: (w) => tool("btn-hint", t("btn.hint"), doHint, { disabled: !canHint, ...(w != null ? { width: w } : {}), hotkey: hkHint, tooltip: t("aria.hint") }) },
    { w: toolW(t("btn.top"), hkTop), draw: (w) => tool("btn-topdown", t("btn.top"), () => render.topDownCamera(), { ...(w != null ? { width: w } : {}), hotkey: hkTop, tooltip: t("aria.top") }) },
  ];
  const fitItem = { w: toolW(t("btn.fit"), hkFit), draw: (w?: number) => tool("btn-camera", t("btn.fit"), () => render.resetCamera(), { ...(w != null ? { width: w } : {}), hotkey: hkFit, tooltip: t("aria.camera") }) };
  if (settlement) {
    if (Rules.checkGather(st) === null) actionItems.unshift(gatherItem);
    if (removeAllowed) actionItems.unshift(removeItem);
    if (!phone) actionItems.push(fitItem);
    const roomTool = readyRoomTool();
    if (roomTool) {
      const label = t("settle.markQuick", null, "Mark room");
      actionItems.push({ w: toolW(label), draw: (w) => tool("btn-quick-mark-room", label, () => selectSettlementTool(roomTool), w != null ? { width: w } : {}) });
    }
  } else if (phone) {
    actionItems.splice(2, 0, fitItem);
  } else {
    actionItems.splice(2, 0,
      { w: toolW(t("btn.skip"), hkSkip), draw: (w) => tool("btn-skip", t("btn.skip"), skip, { ...(w != null ? { width: w } : {}), hotkey: hkSkip, tooltip: t("aria.skip") }) }, fitItem);
  }
  /** A tray of items in rows wrapping at `max` (all one width on phones, never leaving a 1-item orphan row). */
  const trayRows = (items: typeof paletteItems, max: number, even: boolean): { rows: (typeof paletteItems)[]; w: number | undefined } => {
    if (even) {
      const per = Math.max(1, Math.min(items.length, Math.floor((max + 6) / (Math.max(...items.map((i) => i.w)) + 6)) || 1));
      const cols = !settlement && items.length <= 4 ? items.length : Math.min(items.length, Math.max(per, Math.ceil(items.length / 2)));
      const w = Math.floor((max - 6 * (cols - 1)) / cols);
      const rows: (typeof paletteItems)[] = [];
      for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
      return { rows, w };
    }
    const rows: (typeof paletteItems)[] = [[]];
    let used = 0;
    for (const it of items) {
      if (rows[rows.length - 1]!.length && used + 8 + it.w > max) { rows.push([]); used = 0; }
      used += (rows[rows.length - 1]!.length ? 8 : 0) + it.w;
      rows[rows.length - 1]!.push(it);
    }
    return { rows, w: undefined };
  };
  const placeTray = (key: string, items: typeof paletteItems, x: number, y: number, max: number, even: boolean, column = false): { x: number; y: number; w: number; h: number } => {
    const { rows, w } = column ? { rows: items.map((i) => [i]), w: Math.max(...items.map((i) => i.w)) } : trayRows(items, max, even);
    const r = ui.place(key, { anchor: "top-start", x, y }, () => {
      ui.column(`${key}-col`, () => rows.forEach((row, ri) => ui.row(`${key}-r${ri}`, () => { for (const it of row) it.draw(w); }, { spacing: even ? 6 : 8 })), { spacing: even ? 6 : 8, align: "center" });
    }, { style: "tray" });
    const rw = r.width / L.sc, rh = r.height / L.sc;
    lastWidth.set(key, rw); lastHeight.set(key, rh);
    return { x, y, w: rw, h: rh };
  };
  let palR: { x: number; y: number; w: number; h: number }, actR: { x: number; y: number; w: number; h: number };
  const gap = phone || land ? 6 : 10;
  if (phone) {
    const max = L.lw - 16 - 16;
    const ah = lastHeight.get("hud-actions") ?? 70, ph = lastHeight.get("hud-palette") ?? 140;
    actR = placeTray("hud-actions", actionItems, 8, L.lh - ah - 6, max, true);
    palR = placeTray("hud-palette", paletteItems, 8, L.lh - ah - 6 - gap - ph, max, true);
  } else {
    const pw = lastWidth.get("hud-palette") ?? 400, ph = lastHeight.get("hud-palette") ?? 80;
    const aw = lastWidth.get("hud-actions") ?? 90, ah = lastHeight.get("hud-actions") ?? 300;
    const actX = lefty ? (land ? 8 : 14) : L.lw - (land ? 8 : 14) - aw;
    let actY: number;
    // compact: the bottom-right column, never over the goals card above it
    if (L.mode === "compact") actY = Math.max(goalsRect.y + goalsRect.h + 8, L.lh - 96 - ah);
    else actY = land ? topH + 6 : topH + 12;
    actR = placeTray("hud-actions", actionItems, actX, Math.max(topH + 6, actY), 0, false, true);
    const maxPal = land ? L.lw - 200 : Math.min(L.lw - 2 * (aw + 24), 900);
    const palX = lefty && !land ? L.lw - 10 - pw : (L.lw - pw) / 2;
    palR = placeTray("hud-palette", paletteItems, Math.max(4, palX), L.lh - ph - (land ? 6 : 14), Math.max(200, maxPal), false);
  }
  bottomH = Math.min(palR.y, phone ? actR.y : palR.y);

  // --- lesson banner and the guidance line
  let below = phone ? goalsRect.y + goalsRect.h : topH;
  if (round.lesson) {
    const lv = I18n.lessonView(round.lesson);
    let w = Math.min(L.lw * 0.94, 700), x = (L.lw - w) / 2;
    let y = below + 8;
    if (land) { x = goalsRect.x + goalsRect.w + 8; w = Math.max(160, actR.x - 8 - x); y = topH + 6; }
    else if (L.mode === "wide" || L.mode === "compact") {
      // below the goals card when it shares the banner's column
      const overlaps = goalsRect.x < x + w && goalsRect.x + goalsRect.w > x;
      if (overlaps) { x = L.mode === "wide" ? goalsRect.x + goalsRect.w + 12 : 10; w = Math.min(700, (L.mode === "wide" ? actR.x - 12 : goalsRect.x - 10) - x); }
    }
    const r = ui.place("lesson-banner", { anchor: "top-start", x, y }, () => {
      ui.column("lesson-body", () => {
        para(lv.title + " — " + lessonProgress(), w - 34, "lesson-title", "lesson-title");
        para(lv.text, w - 34, "lesson-text", "lesson-text");
        button({ id: "lesson-quit", text: t("btn.exitLesson"), style: ["btn", "btn-ghost", "btn-small"], act: quitLesson });
      }, { spacing: 6, width: w - 34 });
    }, { style: "lesson-banner", width: w });
    below = y + r.height / L.sc;
  }
  if (app.message) {
    let w = phone || land ? Math.min(L.lw - 16, land ? 360 : 720) : Math.min(L.lw * 0.94, 720);
    const mh = lastHeight.get("hud-message") ?? 40;
    let x = (L.lw - w) / 2, y = below + 8;
    if (phone) y = palR.y - mh - 8;
    else if (land) { x = goalsRect.x + goalsRect.w + 8; y = palR.y - mh - 8; }
    else if (L.mode === "wide" && goalsRect.x < x + w && goalsRect.x + goalsRect.w > x) x = Math.max(x, goalsRect.x + goalsRect.w + 12);
    else if (L.mode === "compact" && x + w > goalsRect.x - 8) { w = Math.min(w, goalsRect.x - 16); x = Math.max(8, (goalsRect.x - w) / 2); }
    const r = ui.place("hud-message", { anchor: "top-start", x, y }, () => {
      para(app.message!.text, w - 24, "message", "hud-message-text", true);
    }, { width: w, align: "center" });
    lastHeight.set("hud-message", r.height / L.sc);
  }
  if (round.hoverPreview && !settings.boardMirror) {
    const pw = Math.min(L.lw - 24, Math.max(120, textWidth(round.hoverPreview, "score-preview") + 32));
    const py = desktopKeys
      ? below + (app.message ? (lastHeight.get("hud-message") ?? 40) + 14 : 10)
      : Math.max(topH + 6, palR.y - 42 - (app.message && (phone || land) ? (lastHeight.get("hud-message") ?? 40) + 8 : 0));
    ui.place("hud-preview", { anchor: "top-start", x: (L.lw - pw) / 2, y: py }, () => {
      para(round.hoverPreview!, pw - 16, "score-preview", "hud-preview-text", true);
    }, { width: pw, align: "center" });
  }
  if (app.caption) {
    const w = Math.min(L.lw * 0.9, 420);
    ui.place("caption", { anchor: "top-start", x: (L.lw - w) / 2, y: Math.max(topH, bottomH - 40 - (app.toast ? toastH + 8 : 0) - (app.message && (phone || land) ? (lastHeight.get("hud-message") ?? 40) + 8 : 0)) }, () => {
      para(app.caption!.text, w - 24, "caption-line", "caption-text", true);
    }, { width: w, align: "center" });
  }
  if (settings.boardMirror) boardMirror(L, st);

  // --- the valley in what is left
  let l = 0, r = L.lw, tY = phone ? goalsRect.y + goalsRect.h : topH, b = bottomH;
  if (!phone) {
    if (L.mode !== "compact") { if (lefty) r = Math.min(r, L.lw - goalsRect.w - 20); else l = Math.max(l, goalsRect.x + goalsRect.w); }
    else r = Math.min(r, goalsRect.x);
    if (L.mode !== "compact") { if (actR.x > L.lw / 2) r = Math.min(r, actR.x); else l = Math.max(l, actR.x + actR.w); }
    else if (actR.x > L.lw / 2) r = Math.min(r, actR.x);
  }
  if (r - l < L.lw * 0.45) { l = 0; r = L.lw; }
  if (b - tY < L.lh * 0.35) { tY = Math.min(tY, L.lh * 0.3); b = Math.max(b, L.lh * 0.7); }
  const f = frame();
  const fx = (lx: number): number => (L.ox + lx * L.sc) / f.width;
  const fy = (ly: number): number => (L.oy + ly * L.sc) / f.height;
  render.setFreeRect({ l: fx(l), r: fx(r), t: fy(tY), b: fy(b) }, f.width, f.height);
}

/** The text board: a button per column (its top block and height), legal targets ringed. */
function boardMirror(L: Layout, st: State): void {
  const legal = legalCells();
  const cols = st.cfg.plot.cols;
  const cell = Math.max(44, Math.min(56, (L.lw - 40) / cols - 4));
  const w = cols * (cell + 4) + 12;
  const h = lastHeight.get("mirror") ?? 300;
  const r = ui.place("mirror", { anchor: "top-start", x: (L.lw - w) / 2, y: Math.max(4, bottomH - h - 8) }, () => {
    ui.grid("mirror-plot", () => {
      for (let y = 0; y < st.cfg.plot.rows; y++) for (let x = 0; x < cols; x++) {
        const stack = st.grid[y]![x]!;
        const top = stack.length ? stack[stack.length - 1]! : null;
        const tile = st.settlement?.tiles[y]?.[x];
        const surface = tile ? terrainText(tile) : [];
        const contents = [...stack.map((b) => I18n.blockLabel(b)), ...surface];
        const key = x + "," + y;
        const name = t("mirror.cell", { x: x + 1, y: y + 1, contents: contents.join(", ") || t("mirror.empty") }) + (legal.has(key) ? t("mirror.legal") : "");
        const face = top ? I18n.blockLabel(top).slice(0, 3) + (stack.length > 1 ? " " + stack.length : "") : surface[0]?.slice(0, 3) ?? "·";
        if (ui.style(__l10nStyle(legal.has(key) ? "mirror-legal" : "mirror-cell"), __l10nStyle({ width: cell })).id(`mirror-${x}-${y}`).button(name, {
          content: () => { ui.label(face); },
        })) onMirrorCell(x, y);
      }
    }, { columns: cols, gap: 4 });
  }, { style: "mirror" });
  lastHeight.set("mirror", r.height / L.sc);
}

// ------------------------------------------------------------------ screens
function accountLine(): string {
  if (app.signedOut) return t("starhermit.signedOut");
  const name = platform.displayName();
  if (!name) return t("acct.offline");
  const s = platform.syncState();
  return t("acct.playingAs", { name }) + " · " + (s === "error" ? t("acct.syncOff") : s === "saving" ? t("acct.saving") : t("acct.synced"));
}
function dailyLine(): string {
  const nowMs = Date.now();
  const next = Math.ceil(nowMs / 86400000) * 86400000;
  const left = Math.max(0, next - nowMs);
  const h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
  const done = platform.progress.dailiesDone[utcDate()];
  return (done ? t("daily.done", { n: done }) : "") + t("daily.newIn", { h, m });
}

function titleScreen(L: Layout): void {
  const short = L.lh < 600;
  screen("title", L, (w) => {
    if (L.mode !== "land") art(keyArt, "key", "key-art", Math.min(w, 560), L.lh * (short ? 0.18 : 0.3));
    ui.style(__l10nStyle("logo"), __l10nStyle(L.mode === "phone" || L.mode === "land" ? "logo-compact" : null)).heading("Blockstead");
    para(t("tagline"), w, "tagline", "tagline", true);
    button({ id: "btn-play", text: hasSnapshot() ? t("btn.resumeRound") : t("btn.play"), style: ["btn", "btn-primary", "btn-big"], act: play }, Math.min(w, 420));
    const mini = (id: string, label: string, sub: string, act: () => void): Btn & { sub: string } => ({ id, text: label, sub, act });
    const second = [
      mini("btn-daily", t("btn.daily"), dailyLine(), () => selectMode("daily")),
      mini("btn-journey", t("btn.journey"), Object.keys(platform.progress.journeyStars).length + "/" + Content.JOURNEY.length, () => showScreen("journey")),
      mini("btn-profile", t("btn.profile"), "", () => showScreen("profile")),
      mini("btn-settlement", t("mode.settlement", null, "Settlement"), "", () => showScreen("settlement")),
    ];
    // The daily and Journey buttons carry a small second line (countdown, stages done).
    // On portrait phones, lay the 4 secondary buttons out in a clean 2×2 grid so Settlement is never an orphan.
    if (L.mode === "phone") {
      const colW = Math.floor((w - 10) / 2);
      ui.grid("title-secondary", () => {
        for (const b of second) {
          const opts: ui.ButtonOptions = b.sub ? { content: () => { ui.label(b.text); ui.style(__l10nStyle("mini")).label(b.sub); } } : {};
          if (ui.style(__l10nStyle("btn"), __l10nStyle({ width: colW })).id(b.id).button(b.text, opts)) b.act();
        }
      }, { columns: 2, gap: 10, width: w });
    } else {
      ui.row("title-secondary", () => {
        for (const b of second) {
          const opts: ui.ButtonOptions = b.sub ? { content: () => { ui.label(b.text); ui.style(__l10nStyle("mini")).label(b.sub); } } : {};
          if (ui.style(__l10nStyle("btn")).id(b.id).button(b.text, opts)) b.act();
        }
      }, { wrap: true, width: w, gap: 10, justify: "center", align: "center" });
    }
    flow("title-tertiary", [
      { id: "btn-help", text: t("btn.howto"), style: ["btn", "btn-ghost"], act: () => showScreen("help") },
      { id: "btn-settings", text: t("btn.settings"), style: ["btn", "btn-ghost"], act: () => showScreen("settings") },
      { id: "btn-leaderboard", text: t("btn.scores"), style: ["btn", "btn-ghost"], act: () => showScreen("leaderboard") },
    ], w, "center");
    const account: Btn[] = [];
    const link = platform.inviteLink();
    if (link) {
      account.push({
        id: "btn-invite", text: t("starhermit.invite"), style: ["btn", "btn-ghost"],
        act: () => { try { clipboard.writeText(link); toast2(t("starhermit.inviteCopied")); } catch { toast2(t("starhermit.inviteLink", { link })); } },
      });
    }
    if (!platform.signedIn()) account.push({ id: "btn-sign-in", text: t("starhermit.signIn"), style: ["btn", "btn-ghost"], act: () => { void requestSignIn().catch(() => undefined); } });
    if (account.length) flow("title-account", account, w, "center");
    para(accountLine(), w, "mini", "account-line", true);
  }, { width: 640, card: "title-card", spacing: short ? 8 : 12, align: "center" });
}
function toast2(text: string): void { ui.toast!(text, { duration: 2.4, position: "top", offset: 8, style: "toast" }); ui.announce(text); }

/** A card button: a title, a description and an optional meta line. */
function card(id: string, title: string, desc: string, meta: string, w: number, act: () => void): void {
  const inner = w - 34;
  const clicked = ui.style(__l10nStyle("card"), __l10nStyle({ width: w })).id(id).button(title, {
    content: () => {
      ui.column(`${id}-face`, () => {
        para(title, inner, "card-title");
        if (desc) ui.style(__l10nStyle("card-desc")).paragraph(desc, inner);
        if (meta) para(meta, inner, "card-desc");
      }, { spacing: 2, width: inner });
    },
  });
  if (clicked) act();
}

function modesScreen(L: Layout): void {
  const stages = Object.keys(platform.progress.journeyStars).length;
  // Compact spacing keeps the six cards on one page at 768 px (focus does not take inside a scroll area).
  screen("modes", L, (w) => {
    heading(t("modes.title"), "h2", w);
    for (const id of ["learn", "journey", "daily", "practice", "challenge", "score"]) {
      card(`mode-${id}`, t("mode." + id), t("mode." + id + ".d"), t("mode." + id + ".m", { n: stages }), w, () => selectMode(id));
    }
    card("mode-settlement", t("mode.settlement", null, "Settlement"),
      t("mode.settlement.d", null, "Route water, work a quarry, and build for your neighbors."), "", w, () => selectMode("settlement"));
    button(backBtn("btn-modes-back"));
  }, { spacing: 8 });
}

function settlementScreen(L: Layout): void {
  screen("settlement", L, (w) => {
    heading(t("mode.settlement", null, "Settlement"), "h2", w);
    button(backBtn("btn-settlement-back"));
    for (const cfg of Content.SETTLEMENT) {
      const cleared = (platform.progress.challengeBest[cfg.id] ?? 0) > 0;
      card(`pick-${cfg.id}`, I18n.cfgName(cfg), I18n.cfgIntro(cfg),
        cleared ? t("settle.cleared", null, "Cleared") : "", w, () => settlementSetup(cfg));
    }
  }, { spacing: 8 });
}

function settlementToolsScreen(L: Layout): void {
  const cfg = round.state?.cfg;
  if (!cfg?.settlement) return;
  const commands = toolChoices(cfg);
  screen("settlement-tools", L, (w) => {
    heading(t("settle.tools", null, "Tools"), "h2", w);
    button(backBtn("btn-settlement-tools-back"));
    if (L.mode === "phone" && commands.length >= 6) {
      const gap = 8;
      const cell = (w - gap) / 2;
      ui.grid("settlement-tool-grid", () => {
        commands.forEach((cmd) => settlementToolCard(cmd, cell));
      }, { columns: 2, gap, width: w });
    } else {
      commands.forEach((cmd) => settlementToolCard(cmd, w));
    }
  }, { width: 500, overlay: true, spacing: 8 });
}

function settlementToolCard(cmd: ToolCommand, width: number): void {
  const label = toolLabel(cmd);
  const id = `tool-${cmd.type}-${cmd.option ?? cmd.block ?? "tile"}`;
  const inner = width - 34;
  const recipe = cmd.option ? Rules.BLUEPRINTS[cmd.option] : null;
  if (ui.style(__l10nStyle("card"), __l10nStyle({ width })).id(id).button(label, {
    selected: sameTool(round.settlementTool, cmd),
    content: () => {
      ui.column(`${id}-face`, () => {
        para(label, inner, "card-title");
        para(toolDetail(cmd), inner, "card-desc");
        if (recipe) {
          ui.row(`${id}-shape`, () => recipe.cells.forEach((cell) => {
            const i = cell.x + "-" + cell.y;
            ui.column(`${id}-column-${i}`, () => [...cell.blocks].reverse().forEach((block, h) => {
              ui.column(`${id}-block-${i}-${h}`, () => undefined, { style: swatchClass(block, hvNow()), width: 22, height: 10 });
            }), { spacing: 2 });
          }), { spacing: 4, align: "end" });
          if (cmd.type === "stamp") {
            const cost = Object.entries(recipe.cost).map(([block, n]) => I18n.blockLabel(block) + " ×" + n).join(" · ");
            para(cost, inner, "mini");
          } else if (cmd.option) {
            const name = roomName(cmd.option);
            para(t("settle.roomShape", { room: name }, `${name} pattern from left to right`), inner, "mini");
          }
        }
      }, { spacing: 4, width: inner });
    },
  })) selectSettlementTool(cmd);
}

function setupScreen(L: Layout): void {
  const s = app.setup;
  if (!s) { back(); return; }
  screen("setup", L, (w) => {
    heading(t("setup.title"), "h2", w);
    heading(I18n.cfgName(s.cfg), "h3", w);
    para(I18n.cfgIntro(s.cfg), w, "text", "setup-intro");
    ui.column("setup-facts", () => { s.facts.forEach((f, i) => para("• " + f, w - 8, "fact", `fact-${i}`)); }, { spacing: 4, width: w });
    para(s.ranked ? t("setup.ranked") : t("setup.unranked"), w, "mini", "setup-ranked");
    if (s.options) {
      flow("setup-options", s.options.map((o) => ({
        id: `opt-${o.value}`, text: o.label, selected: o.active, act: () => setupOption(o.value),
      })), w);
    }
    flow("setup-row", [
      { id: "btn-start-round", text: t("btn.start"), style: ["btn", "btn-primary"], act: startSetupRound },
      backBtn("btn-setup-back"),
    ], w);
  });
}

function journeyScreen(L: Layout): void {
  const p = platform.progress;
  const levels = Content.JOURNEY;
  screen("journey", L, (w) => {
    const backW = buttonWidth(t("btn.back"), ["btn", "btn-ghost"]);
    ui.row("journey-head", () => {
      ui.column("journey-title-slot", () => heading(t("journey.title"), "h2", Math.max(100, w - backW - 12)), { width: Math.max(100, w - backW - 12) });
      button(backBtn("btn-journey-back"));
    }, { width: w, align: "center", spacing: 12 });
    para(t("journey.stars", { n: levels.reduce((n, l) => n + (p.journeyStars[l.id] ?? 0), 0), max: levels.length * 3 }), w, "mini", "journey-stars");
    const cols = Math.max(2, Math.floor((w + 10) / (150 + 10)));
    const cell = (w - 10 * (cols - 1)) / cols;
    ui.grid("journey-grid", () => {
      levels.forEach((l, i) => {
        const stars = p.journeyStars[l.id] ?? 0;
        const unlocked = i === 0 || (p.journeyStars[levels[i - 1]!.id] ?? 0) > 0;
        const name = I18n.cfgName(l);
        const label = t("jcell.aria", { n: i + 1, name }) + (unlocked ? t("jcell.stars", { s: stars }) : t("jcell.locked"));
        const clicked = ui.style(__l10nStyle("level-cell"), __l10nStyle(l.mastery ? "level-mastery" : null), __l10nStyle({ width: cell })).id(`stage-${i + 1}`).button(label, {
          disabled: !unlocked,
          content: () => {
            ui.column(`stage-${i + 1}-face`, () => {
              ui.style(__l10nStyle("level-num")).label(String(i + 1));
              para(name, cell - 26, "level-name");
              ui.style(__l10nStyle("level-stars")).label(unlocked ? "★".repeat(stars) + "☆".repeat(3 - stars) : "—");
            }, { spacing: 3, width: cell - 26 });
          },
        });
        if (clicked) startRound(l, "journey", i);
      });
    }, { columns: cols, gap: 10, width: w });
  }, { width: 900 });
}

function learnScreen(L: Layout): void {
  screen("learn", L, (w) => {
    heading(t("learn.title"), "h2", w);
    for (const l of Content.tutorialLessons()) {
      const v = I18n.lessonView(l);
      const done = !!platform.progress.tutorialDone[l.id];
      card(`lesson-${l.id}`, (done ? "✓ " : "") + v.title, v.text, done ? t("les.replay") : t("les.start"), w, () => startLesson(l.id));
    }
    button(backBtn("btn-learn-back"));
  }, { spacing: 8 });
}

function pauseScreen(L: Layout): void {
  if (!round.state) { showScreen("title"); return; }
  screen("pause", L, (w) => {
    heading(t("pause.title"), "h2", w);
    button({ id: "btn-resume", text: t("btn.resume"), style: ["btn", "btn-primary", "btn-big"], act: resumeRound }, Math.min(w, 420));
    ui.column("pause-stack", () => {
      button({ id: "btn-pause-settings", text: t("btn.settings"), act: () => showScreen("settings") }, w);
      button({ id: "btn-pause-help", text: t("btn.help"), act: () => showScreen("help") }, w);
      button({ id: "btn-restart", text: t("btn.restart"), act: restartRound }, w);
      button({ id: "btn-leave", text: t("btn.leave"), style: ["btn", "btn-danger"], act: () => { leaveRound(false); showScreen("title"); } }, w);
    }, { spacing: 10, width: w });
  }, { overlay: true, align: "center" });
}

function resultsScreen(L: Layout): void {
  const r = app.results;
  if (!r) { showScreen("title"); return; }
  screen("results", L, (w) => {
    heading(r.title, "h2", w);
    if (L.lh >= 640) art(r.won ? winArt : loseArt, "results", "result-art", Math.min(w, 420), Math.min(L.lh * 0.18, 260));
    para(r.headline, w, "headline", "results-headline");
    ui.grid("results-table", () => {
      for (const [k, v] of r.rows) {
        const total = k === t("r.total");
        ui.style(__l10nStyle(total ? "res-total" : "res-td")).label(k);
        ui.style(__l10nStyle(total ? "res-total" : "res-pts")).label(v);
      }
    }, { columns: [{ fr: 1 }, { width: "auto", align: "end" }], gap: 0, width: w, rowStyle: "res-row" });
    if (r.stars) ui.style(__l10nStyle("stars")).id("results-stars").label("★".repeat(r.stars) + "☆".repeat(3 - r.stars));
    r.achievements.forEach((a, i) => para("★ " + a.name + " — " + a.desc, w, "text", `results-ach-${i}`));
    para(r.compare, w, "mini", "results-compare");
    const lb = app.lb;
    if (lb) para(lb.pending ? t("lb.posting") : !lb.posted ? t("lb.notPosted") : lb.rank ? t("lb.rank", { rank: lb.rank }) : t("lb.posted"), w, "mini", "results-lb");
    const row: Btn[] = [];
    if (r.hasNext) row.push({ id: "btn-results-next", text: r.nextLabel, style: ["btn", "btn-primary"], act: nextStage });
    row.push({ id: "btn-results-retry", text: t("btn.retry"), style: r.hasNext ? ["btn"] : ["btn", "btn-primary"], act: restartRound });
    row.push({ id: "btn-results-menu", text: t("btn.menu"), style: ["btn", "btn-ghost"], act: () => { leaveRound(true); showScreen("title"); } });
    flow("results-row", row, w);
  }, { overlay: true });
}

function settingsScreen(L: Layout): void {
  screen("settings", L, (w) => {
    heading(t("settings.title"), "h2", w);
    const inner = w - 30;
    const check = (key: string, label: string): void => {
      ui.row(`row-${key}`, () => {
        const cur = !!settings[key];
        const next = ui.id(`set-${key}`).checkbox(label, cur);
        if (next !== cur) platform.setSetting(key, next);
      }, { style: "setting-row", width: inner, align: "center" });
    };
    const select = (key: string, label: string, options: [string, string][]): void => {
      ui.row(`row-${key}`, () => {
        para(label, inner * 0.5, "setting-label");
        ui.spacer();
        const idx = Math.max(0, options.findIndex(([v]) => v === settings[key]));
        const next = ui.id(`set-${key}`).select(label, idx, options.map(([, l]) => l));
        if (next !== idx) platform.setSetting(key, options[next]![0]);
      }, { style: "setting-row", width: inner, align: "center", spacing: 8 });
    };
    const fieldset = (key: string, legend: string, build: () => void): void => {
      ui.column(`fs-${key}`, () => { ui.style(__l10nStyle("legend")).label(legend); build(); }, { style: "fieldset", width: w, spacing: 4 });
    };
    fieldset("audio", t("set.audio"), () => check("captions", t("set.captions")));
    fieldset("graphics", t("set.graphics"), () => select("colorPalette", t("set.colorPalette"), [["standard", t("pal.standard")], ["high-visibility", t("pal.high-visibility")]]));
    fieldset("controls", t("set.controls"), () => {
      check("leftHanded", t("set.leftHanded"));
      check("haptics", t("set.haptics"));
      check("boardMirror", t("set.boardMirror"));
      check("confirmMoves", t("set.confirmMoves"));
    });
    // Sound, graphics, language, controls and accessibility are the runtime's Options.
    button({ id: "btn-options", text: t("set.options"), act: () => __l10nOptions() }, Math.min(w, buttonWidth(t("set.options"), PLAIN)));
    button({ id: "btn-settings-done", text: t("btn.done"), style: ["btn", "btn-primary"], act: back });
  }, { width: 900, overlay: true });
}

function helpScreen(L: Layout): void {
  const cards: [string, string, string][] = [
    ["goal", "", ""],
    ["gather", t("h.gather.k", { k: keyName("gather") }).replace("⛏", t("btn.gather")), ""],
    ["place", t("h.place.k", { a: keyName("block1"), b: keyName("block5"), p: keyName("place") }), ""],
    ["support", "", ""],
    ["toppers", "", ""],
    ["remove", t("h.remove.k", { r: keyName("remove"), u: keyName("undo") }), ""],
    ["hints", keyName("hint"), ""],
    ["camera", t("h.camera.k", { c: keyName("camera"), t: keyName("topdown") }), ""],
    ["pause", t("h.pause.k", { p: keyName("pause"), b: keyName("back") }), t("help.pad")],
  ];
  screen("help", L, (w) => {
    heading(t("help.title"), "h2", w);
    for (const [id, keys, extra] of cards) {
      ui.column(`help-${id}`, () => {
        para(t("h." + id), w - 30, "help-h");
        ui.style(__l10nStyle("help-p")).paragraph(tx("h." + id + ".b"), w - 30);
        if (keys) para(keys, w - 30, "mini");
        if (extra) para(extra, w - 30, "mini");
      }, { style: "help-card", width: w, spacing: 4 });
    }
    button({ id: "btn-help-done", text: t("btn.done"), style: ["btn", "btn-primary"], act: back });
  }, { width: 900, overlay: true });
}

function profileScreen(L: Layout): void {
  const p = platform.progress;
  const stars = Object.values(p.journeyStars).reduce((a, b) => a + b, 0);
  const name = platform.displayName() ?? guestLabel();
  screen("profile", L, (w) => {
    const backW = buttonWidth(t("btn.back"), ["btn", "btn-ghost"]);
    ui.row("profile-head", () => {
      ui.column("profile-title-slot", () => heading(t("profile.title"), "h2", Math.max(100, w - backW - 12)), { width: Math.max(100, w - backW - 12) });
      button(backBtn("btn-profile-back"));
    }, { width: w, align: "center", spacing: 12 });
    heading(name, "h3", w);
    para(platform.signedIn() ? t("prof.signedIn", { name }) : t("prof.guest"), w, "mini", "profile-sub");
    const stats = [
      t("st.rounds", { n: p.stats.rounds }), t("st.wins", { n: p.stats.wins }), t("st.placed", { n: p.stats.placed }),
      t("st.height", { n: p.stats.bestHeight }), t("st.stars", { n: stars }), t("st.endless", { n: p.endlessBest }),
      t("st.dailies", { n: Object.keys(p.dailiesDone).length }), t("st.time", { t: fmtClock(p.stats.playMs) }),
    ];
    ui.column("profile-stats", () => stats.forEach((s, i) => para("• " + s, w, "text", `stat-${i}`)), { spacing: 3, width: w });
    heading(t("prof.ach"), "h3", w);
    ui.column("profile-ach", () => {
      for (const a of Content.ACHIEVEMENTS) {
        const v = I18n.achievementView(a), got = !!p.achievements[a.key];
        para((got ? "★ " : "☆ ") + v.name + " — " + v.desc, w, got ? "ach" : "ach-locked", `ach-${a.key}`);
      }
    }, { spacing: 5, width: w });
    heading(t("prof.themes"), "h3", w);
    flow("profile-themes", Content.THEMES.map((th) => {
      const unlocked = stars >= th.unlockStars;
      return {
        id: `theme-${th.id}`, text: I18n.themeName(th) + (unlocked ? "" : ` (${th.unlockStars}★)`), disabled: !unlocked,
        selected: settings.theme === th.id, act: () => selectTheme(th.id),
      };
    }), w);
    if (app.confirmErase) {
      para(t("prof.confirm"), w, "text", "profile-confirm");
      flow("profile-confirm-row", [
        { id: "btn-erase-yes", text: t("prof.yes"), style: ["btn", "btn-danger"], act: eraseAll },
        { id: "btn-erase-no", text: t("prof.no"), act: () => { app.confirmErase = false; } },
      ], w);
    } else {
      button({ id: "btn-erase", text: t("prof.erase"), style: ["btn", "btn-danger"], act: () => { app.confirmErase = true; ui.setFocus(t("prof.no")); } });
    }
  }, { width: 900 });
}

function leaderboardScreen(L: Layout): void {
  const date = utcDate();
  const boards = [{ id: "global", label: t("lb.global") }, { id: "daily:" + date, label: t("lb.today") }];
  if (!boards.some((b) => b.id === app.lbActive)) app.lbActive = "global";
  const entries = Store.sortEntries(Store.loadBoards().entries.filter((e) => e.board === app.lbActive));
  screen("leaderboard", L, (w) => {
    const backW = buttonWidth(t("btn.back"), ["btn", "btn-ghost"]);
    ui.row("lb-head", () => {
      ui.column("lb-title-slot", () => heading(t("lb.title"), "h2", Math.max(100, w - backW - 12)), { width: Math.max(100, w - backW - 12) });
      button(backBtn("btn-lb-back"));
    }, { width: w, align: "center", spacing: 12 });
    flow("lb-tabs", boards.map((b) => ({ id: `lb-${b.id}`, text: b.label, selected: b.id === app.lbActive, act: () => { app.lbActive = b.id; } })), w);
    para(t("lb.note"), w, "mini", "lb-note");
    if (!entries.length) { para(t("lb.empty"), w, "text", "lb-empty"); }
    else {
      const me = platform.userId();
      ui.grid("lb-table", () => {
        for (const h of ["#", t("lb.player"), t("lb.score"), t("lb.time"), t("lb.when")]) ui.style(__l10nStyle("lb-th")).label(h);
        entries.slice(0, 50).forEach((e, i) => {
          const nm = e.player ? (e.player === me ? t("lb.you", { name: platform.nameFor(e.player) }) : platform.nameFor(e.player)) : (e.name ?? "—");
          ui.style(__l10nStyle("lb-td")).label(String(i + 1));
          ui.style(__l10nStyle("lb-td")).label(nm);
          ui.style(__l10nStyle("lb-td")).label(String(e.score));
          ui.style(__l10nStyle("lb-td")).label(e.durationMs ? fmtClock(e.durationMs) : "—");
          ui.style(__l10nStyle("lb-td")).label(e.at ? new Date(e.at).toISOString().slice(0, 10) : "—");
        });
      }, { columns: ["auto", { fr: 1 }, "auto", "auto", "auto"], gap: 0, width: w, rowStyle: "lb-row" });
    }
  }, { width: 900 });
}

export function drawScreens(): void {
  if (!(currentScreen() === "help")) { drawScreensImmediate(); return; }
  const actions = ["pause","back","prev","next","place","gather","remove","undo","hint","camera","topdown","skip","block1","block2","block3","block4","block5","prev_block","next_block"];
  const version = JSON.stringify([(app as any).settings ?? (app as any).options ?? {}, (platform as any).options ?? {}, actions.map((action) => bindings(action))]);
  ui.retain!("help-screen", version, drawScreensImmediate);
}
