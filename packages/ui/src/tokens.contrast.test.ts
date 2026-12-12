import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// WCAG 2.2 AA contrast check for every documented text/background and UI-component
// pairing in tokens.css (docs/ux/DESIGN_SYSTEM.md "colour roles"). Keeps the palette
// honest as the single source of truth: if a value changes here, this test catches
// a regression below 4.5:1 (normal text) or 3:1 (large text / UI component boundaries).

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!m) throw new Error(`Not a hex colour: ${hex}`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexToRgb(hexA));
  const lb = relativeLuminance(hexToRgb(hexB));
  const [lighter, darker] = la > lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

const tokensPath = fileURLToPath(new URL("./tokens.css", import.meta.url));
const css = readFileSync(tokensPath, "utf8");

function token(name: string): string {
  const m = new RegExp(`--am-color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`Token --am-color-${name} not found in tokens.css`);
  return m[1];
}

const colors = {
  bg: token("bg"),
  surface: token("surface"),
  text: token("text"),
  textMuted: token("text-muted"),
  border: token("border"),
  primary: token("primary"),
  onPrimary: token("on-primary"),
  success: token("success"),
  warning: token("warning"),
  danger: token("danger"),
  focus: token("focus"),
};

describe("design tokens contrast (WCAG 2.2 AA)", () => {
  const normalTextPairs: Array<[string, string, string]> = [
    ["text on bg", colors.text, colors.bg],
    ["text on surface", colors.text, colors.surface],
    ["text-muted on bg", colors.textMuted, colors.bg],
    ["text-muted on surface", colors.textMuted, colors.surface],
    ["on-primary on primary (button label)", colors.onPrimary, colors.primary],
  ];

  it.each(normalTextPairs)("%s is >= 4.5:1", (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // Status colours are used for icon + text labels at normal size (StatusBadge),
  // so they must also clear 4.5:1 against both surfaces they appear on.
  const statusPairs: Array<[string, string, string]> = [
    ["success on bg", colors.success, colors.bg],
    ["success on surface", colors.success, colors.surface],
    ["warning on bg", colors.warning, colors.bg],
    ["warning on surface", colors.warning, colors.surface],
    ["danger on bg", colors.danger, colors.bg],
    ["danger on surface", colors.danger, colors.surface],
  ];

  it.each(statusPairs)("%s is >= 4.5:1", (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // UI component boundaries (borders, focus ring) need >= 3:1 against the surface
  // they sit on (WCAG 1.4.11 non-text contrast).
  const uiPairs: Array<[string, string, string]> = [
    ["border on surface", colors.border, colors.surface],
    ["border on bg", colors.border, colors.bg],
    ["focus ring on surface", colors.focus, colors.surface],
    ["focus ring on bg", colors.focus, colors.bg],
    ["primary on surface (button boundary)", colors.primary, colors.surface],
  ];

  it.each(uiPairs)("%s is >= 3:1", (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
