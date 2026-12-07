// Localization: assets/strings.json (the nine StarHermit locales) on the
// engine's string tables, in the interface language the runtime reports
// (Options › Language, else the account's or the device's); account lines the
// engine has are its `starhermit.*`.
import {files, preferences, strings} from "starhermit:engine";

// Locale tables are split per language. Only the player's fallback chain is
// parsed and kept (en-US first, so it remains the default). Other locales stay
// in the package until the language changes.
const __stringLocales = new Set<string>();
let __stringsBusy = false;
let __stringsWatching = false;
function loadGameStrings(dir: string): void {
  if (__stringsBusy) return;
  __stringsBusy = true;
  try {
    let tag = "en";
    try {
      const language = preferences().language;
      if (language) tag = language;
    } catch { /* preferences are not ready while the module is still loading */ }
    const want = stringLocalesFor(tag);
    const ordered = [...want.filter((locale) => locale === "en-US"), ...want.filter((locale) => locale !== "en-US")];
    const batch: { [locale: string]: unknown } = {};
    for (const locale of ordered) {
      if (__stringLocales.has(locale)) continue;
      const path = `${dir}/${locale}.json`;
      if (!files.exists(path)) continue;
      const table = files.readJson(path);
      if (!table || typeof table !== "object" || Array.isArray(table)) continue;
      batch[locale] = table;
    }
    const added = Object.keys(batch);
    if (added.length) {
      strings.load(batch);
      for (const locale of added) __stringLocales.add(locale);
    }
  } finally {
    __stringsBusy = false;
  }
  if (!__stringsWatching) {
    __stringsWatching = true;
    strings.onChange(() => loadGameStrings(dir));
  }
}
function stringLocalesFor(tag: string): string[] {
  const out: string[] = [];
  const add = (locale: string): void => { if (locale && !out.includes(locale)) out.push(locale); };
  const bits = tag.replace(/_/g, "-").split("-").filter(Boolean);
  const language = (bits[0] || "en").toLowerCase();
  const regionBit = bits.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part));
  const region = regionBit ? (/^\d{3}$/.test(regionBit) ? regionBit : regionBit.toUpperCase()) : "";
  add(region ? `${language}-${region}` : language);
  if (bits.length > 2) {
    add(bits.map((part, index) => index === 0 ? language : (/^[A-Za-z]{2}$/.test(part) ? part.toUpperCase() : part)).join("-"));
  }
  if (language === "en" && region && region !== "US" && region !== "CA") add("en-001");
  if (language === "en" && region && region !== "US") add("en-GB");
  if (language === "es" && region !== "ES") add("es-419");
  if (language === "es") add("es-ES");
  if (language === "fr") add("fr-FR");
  if (language === "fr" && region === "CA") add("fr-CA");
  if (language === "de") add("de-DE");
  if (language === "pt" && region !== "BR") add("pt-PT");
  if (language === "pt") add("pt-BR");
  if (language === "it") add("it-IT");
  if (language === "nl") add("nl-NL");
  if (language === "ja") add("ja-JP");
  if (language === "zh") {
    const traditional = region === "HK" || region === "TW" || region === "MO";
    add(traditional ? "zh-HK" : "zh-CN");
    if (!traditional) add("zh-SG");
  }
  if (language === "yue") add("yue-HK");
  if (language === "ru") add("ru-FI");
  add(language);
  add("en-US");
  return out;
}
import * as ui from "starhermit:ui";
import type { Achievement, Cfg, Lesson, Theme } from "./classic.ts";

loadGameStrings("assets/l10n/strings");
strings.defaultLocale = "en-US";
ui.setLanguage(strings.locale);
const listeners = new Set<() => void>();
strings.onChange((locale) => { ui.setLanguage(locale); for (const fn of listeners) fn(); });

export function currentLocale(): string { return strings.locale; }
/** fn() after the interface language changed. */
export function onLocaleChange(fn: () => void): void { listeners.add(fn); }

type Vars = Record<string, string | number>;
/** A game string by key in the player's language; `{name}` placeholders from vars. */
export function t(key: string, vars?: Vars | null, fallback?: string): string {
  if (fallback !== undefined && !strings.has(key)) return fallback;
  return strings.t(key, vars ?? undefined);
}

/** Content names in the current language (content keeps English names as data). */
export const I18n = {
  blockLabel(id: string): string { return t("block." + id, null, id); },
  cfgName(cfg: Cfg | null | undefined): string {
    if (!cfg) return "";
    if (cfg.kind === "journey") return t("lvl." + cfg.id, null, cfg.name);
    if (cfg.kind === "challenge") return t("ch." + cfg.id, null, cfg.name);
    if (cfg.kind === "settlement") return t("settle.name." + cfg.id, null, cfg.name);
    if (cfg.kind === "practice") return t("prac." + cfg.id, null, cfg.name);
    if (cfg.kind === "score") return t("score.name", null, cfg.name);
    if (cfg.kind === "daily") return t("daily.name", { date: cfg.date ?? "" });
    if (cfg.kind === "tutorial") return t("les." + cfg.id, null, cfg.name || cfg.id);
    return cfg.name || cfg.id || "";
  },
  cfgIntro(cfg: Cfg | null | undefined): string {
    if (!cfg || !cfg.intro) return "";
    if (cfg.kind === "journey") return t("intro." + cfg.id, null, cfg.intro);
    if (cfg.kind === "challenge") return t("chi." + cfg.id, null, cfg.intro);
    if (cfg.kind === "settlement") return t("settle.intro." + cfg.id, null, cfg.intro);
    if (cfg.kind === "score") return t("score.intro", null, cfg.intro);
    if (cfg.kind === "daily") return t("daily.intro", null, cfg.intro);
    return cfg.intro;
  },
  lessonView(l: Lesson): { id: string; title: string; text: string; goal: Lesson["goal"] } {
    return { id: l.id, goal: l.goal, title: t("les." + l.id, null, l.title), text: t("lest." + l.id, null, l.text) };
  },
  achievementView(a: Achievement): { key: string; name: string; desc: string } {
    return { key: a.key, name: t("ach." + a.key, null, a.name), desc: t("achd." + a.key, null, a.desc) };
  },
  themeName(th: Theme): string { return t("theme." + th.id, null, th.name); },
};

// Colour emoji are not in the runtime's fonts (they draw as boxes): the
// string tables' icons (⛏ in Help's Gather line) are dropped where text is
// drawn. ← → ↑ ↓ ★ ☆ ✓ ○ ♪ are plain text symbols and stay.
const EMOJI = /\s*[\u{1F000}-\u{1FFFF}\u{23E9}-\u{23FA}\u{26CF}\u{26F0}\u{FE0F}]/gu;
/** t() without its emoji icons. */
export function tx(key: string, vars?: Vars | null, fallback?: string): string {
  return t(key, vars, fallback).replace(EMOJI, "").trim();
}
