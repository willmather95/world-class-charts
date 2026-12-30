// The chart, keyboard readout and export use the same calculations.
import { useEffect, type RefObject } from "react";
import { fmt, fmtDelta, fmtPercent, pctChange, tone, type Polarity, type NumKind } from "./format";
import { isNum, niceTicks } from "./lib";

export type Reading = { label: string; value: number | null };
export type Contributor = Reading & { /** Optional context under the signed change. */ note?: string };
export type ClimbStep = Contributor & { value: number; from: number; to: number; gap?: boolean; other?: boolean };

// Compute in display units so inputs, labels, totals and discrepancies agree.
const units = { currency: 100, percent: 10000, number: 1000000 };
const ticks = (v: number, kind: NumKind) => Math.sign(v) * Math.round(Math.abs(v) * units[kind]);
export const rounded = (v: number, kind: NumKind) => ticks(v, kind) / units[kind];

export function exact(v: number | null, kind: NumKind = "currency", signed = false) {
  if (!isNum(v)) return "n/a";
  const value = rounded(v, kind);
  // A real amount too small to show never prints as zero. Anything up to 1e-6 is arithmetic noise and does.
  if (!value && Math.abs(v) > 1e-6) return (v < 0 ? ">" : "<") + (kind === "percent" && signed ?
    fmtDelta(Math.sign(v) * .01, "points", { decimals: 2 }) : fmt(Math.sign(v) / units[kind], kind, { compact: false, decimals: kind === "number" ? 6 : 2, showCents: true })).replace("+", "");
  if (kind === "percent" && signed) return fmtDelta(value * 100, "points", { decimals: 2 });
  return (signed ? fmtDelta : fmt)(value, kind, { compact: false, decimals: kind === "number" ? 6 : 2, showCents: kind === "currency" && !Number.isInteger(value) });
}

/** Preserve the reported end. A missing contributor never gets an invented value. */
export function climbSteps(start: number | null, end: number | null, contributors: Contributor[], kind: NumKind = "currency") {
  const known = contributors.filter((s): s is Contributor & { value: number } => isNum(s.value));
  const missing = contributors.filter(s => !isNum(s.value));
  const steps: ClimbStep[] = [];
  if (!isNum(start) || !isNum(end)) return { steps, missing };

  const shown: (Contributor & {value: number; other?: boolean})[] = [];
  if (known.length > 8) {
    const ranked = known.map((s, i) => ({ i, size: Math.abs(s.value) })).sort((a, b) => b.size - a.size);
    const keep = new Set(ranked.slice(0, 7).map(s => s.i));
    let rest = 0;
    known.forEach((s, i) => {
      if (keep.has(i)) shown.push(s);
      else rest += s.value;
    });
    shown.push({ label: `Other (${known.length - 7})`, value: rest, other: true });
  } else shown.push(...known);
  const unit = units[kind];
  // Add the exact amounts and round only what is shown. Rounding each part first invents a gap.
  let exactTotal = start * unit, total = ticks(start, kind);
  for (const item of shown) {
    const from = total / unit;
    exactTotal += item.value * unit;
    total = ticks(exactTotal / unit, kind);
    steps.push({ ...item, value: rounded(item.value, kind), from, to: total / unit });
  }
  const gap = ticks(end, kind) - total, last = steps[steps.length - 1];
  if (last && Math.abs(end * unit - exactTotal) < .5) last.to = rounded(end, kind);
  else if (gap) steps.push({ label: "Unexplained gap", value: gap / unit, from: total / unit, to: rounded(end, kind), gap: true });
  return { steps, missing };
}

export type BaselineRow = { label: string; actual: number | null; base: number | null };
export type BaselineGroup = { label: string; comparedWith: string; rows: BaselineRow[] };

export function compareRow({ actual, base }: BaselineRow, kind: NumKind = "currency") {
  if (!isNum(actual) || !isNum(base)) return { dollars: null, percent: null, isNew: false };
  const a = ticks(actual, kind), b = ticks(base, kind);
  return { dollars: (a - b) / units[kind], percent: a === b ? 0 : pctChange(a, b), isNew: b === 0 && a !== 0 };
}

/** One domain across all groups. A zero-only series still has a labeled origin. */
export function baselineTicks(values: (number | null)[], count = 5) {
  let min = 0, max = 0;
  for (const value of values) if (isNum(value)) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return niceTicks(min, min === 0 && max === 0 ? 1 : max, count);
}

export type HeadlinePart = { text: string; tone: ReturnType<typeof tone> };
export type DashboardHeadline = { text: string; parts: HeadlinePart[] };

/** Pass a lead-in such as "November bookings brought in". Omit unknown comparisons. */
export function dashboardHeadline({ lead, actual, goal, previous, previousLabel = "last period", kind = "currency", polarity }: {
  lead: string; actual: number | null; goal?: number | null; previous?: number | null;
  previousLabel?: string; kind?: NumKind; polarity?: Polarity;
}): DashboardHeadline {
  const parts: HeadlinePart[] = [{text: isNum(actual) ? `${lead} ${exact(actual, kind)}` : "No data for this period", tone: "neutral"}];
  function add(base: number | null | undefined, isGoal: boolean) {
    if (!isNum(actual) || !isNum(base)) return;
    const a = ticks(actual, kind), b = ticks(base, kind);
    const delta = a - b, ratio = pctChange(a, b);
    const size = kind === "percent" ? fmtDelta(Math.abs(delta) / 100, "points", { decimals: 2 }).replace(/^\+/, "") :
      ratio == null || Math.abs(ratio) < .0005 ? exact(Math.abs(delta) / units[kind], kind) : fmtPercent(Math.abs(ratio), 1);
    const text = isGoal ? (delta ? `${size} ${delta > 0 ? "over" : "under"} goal` : "on goal") :
      `${delta ? `${delta > 0 ? "up" : "down"} ${size}` : "unchanged"} from ${previousLabel}`;
    parts.push({ text, tone: tone(delta, polarity) });
  }
  add(goal, true);
  add(previous, false);
  return { parts, text: parts.map(p => p.text).join(", ") + "." };
}

/** Name a sole majority contributor only when the breakdown accounts for the change. */
export function dashboardSupport({start, end, contributors, previousLabel, kind = "currency"}: {
  start: number | null; end: number | null; contributors: Contributor[]; previousLabel: string; kind?: NumKind;
}) {
  if (!isNum(start) || !isNum(end) || !previousLabel.trim()) return;
  const net = ticks(end, kind) - ticks(start, kind);
  if (!net) return;
  const { steps, missing } = climbSteps(start, end, contributors, kind);
  if (missing.length || steps.some(s => s.gap)) return;
  const leads = contributors.filter(s => isNum(s.value) && ticks(s.value, kind) / net > .5);
  if (leads.length === 1 && leads[0].label.trim())
    return `${leads[0].label} drove most of the ${net > 0 ? "gain over" : "decline from"} ${previousLabel}.`;
}

/** Touch selection survives pointer-up. Dismiss it even when a tap outside doesn't move focus. */
export function useClearOutside(plot: RefObject<HTMLElement | null>, select: (i: null) => void) {
  useEffect(() => {
    const clear = (e: PointerEvent) => {
      if (!plot.current?.contains(e.target as Node)) select(null);
    };
    document.addEventListener("pointerdown", clear);
    return () => document.removeEventListener("pointerdown", clear);
  }, [plot, select]);
}
