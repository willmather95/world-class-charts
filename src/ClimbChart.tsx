"use client";
import { useId, type ReactNode } from "react";
import { ChartCard, SparseNote, type StateProps } from "./ChartCard";
import { climbSteps, exact, rounded, useClearOutside, type ClimbStep, type Contributor, type Reading } from "./dashboard";
import { tone, type NumKind, type Polarity } from "./format";
import { LiveRegion, usePlotNav } from "./interaction";
import { c, isNum, scaleLinear, useWidth } from "./lib";

export interface ClimbChartProps extends StateProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  source?: string;
  start: Reading;
  end: Reading;
  contributors: Contributor[];
  goal?: number | null;
  kind?: NumKind;
  polarity?: Polarity;
  /** Plot height in px. Leave it out except on a TV, where the page must fit one screen. */
  height?: number;
}

export function ClimbChart({ title, subtitle, action, source, start, end, contributors, goal,
  kind = "currency", polarity = "up-good", height, ...state }: ClimbChartProps) {
  const { steps, missing } = climbSteps(start.value, end.value, contributors, kind);
  const gap = steps.find(s => s.gap);
  const show = (n: number | null, signed = false) => exact(n, kind, signed);
  // Keep every original row, even those combined in Other. Missing amounts have no running total.
  let running = start.value;
  const table = {
    caption: title, scroll: "compact" as const, columns: ["Item", "Change", "Total"],
    rows: [
      [start.label, "", show(start.value)],
      ...contributors.map(s => {
        if (isNum(s.value) && isNum(running)) running += s.value;
        return [s.label, show(s.value, true), isNum(s.value) ? show(running) : "n/a"];
      }),
      ...(gap ? [[gap.label, show(gap.value, true), show(gap.to)]] : []),
      [end.label, "", show(end.value)],
      ...(isNum(goal) ? [["Goal", "", show(goal)]] : []),
    ],
  };
  return (
    <ChartCard title={title} subtitle={subtitle} action={action} source={source} table={table}
      empty={!contributors.length && !gap} skeleton="line" bodyHeight={320}
      className="[&>header]:flex-wrap [&>footer]:flex-wrap [&>header_h3_span]:whitespace-normal [overflow-wrap:anywhere]" {...state}>
      {polarity === "down-good" && <p className="mb-2 text-[13px] leading-5 text-wc-muted">Lower is better.</p>}
      {steps.length ? <ClimbPlot {...{ title, start, end, goal, steps, kind, polarity, height }} /> :
        <p>{start.label} {show(start.value)}. {end.label} {show(end.value)}. {isNum(start.value) && isNum(end.value)
          ? "No contribution amounts available." : "Both totals are needed to show the change."}</p>}
      {missing.length > 0 && <SparseNote>No data for {missing.map(s => s.label).join(", ")}. Only known contributions count toward the running total.</SparseNote>}
    </ChartCard>
  );
}

function ClimbPlot({ title, start, end, steps, goal, kind, polarity, height: fixed }: {
  title: string; start: Reading; end: Reading; steps: ClimbStep[]; goal?: number | null;
  kind: NumKind; polarity: Polarity; height?: number;
}) {
  const [wrap, width] = useWidth<HTMLDivElement>();
  const hatch = useId().replace(/:/g, "");
  const n = steps.length;
  const startWidth = Math.min(width / (n + 1), width * .18);
  const slot = (width - startWidth) / n;
  const amount = (value: number | null, signed = false) => exact(value, kind, signed);
  // Use a numbered key if a name or amount cannot fit above its ledge.
  const key = slot < 112 || steps.some(s => Math.max(s.label.length * (slot >= 150 ? 9 : 7), amount(s.value, true).length * (slot >= 150 ? 14 : 10)) > slot - 16);
  const tv = width >= 1500;
  const height = fixed ?? (tv ? 336 : key ? 192 : width >= 900 ? 264 : 240);
  const initial = steps[0].from, final = steps[n - 1].to;
  const values = [initial, ...steps.map(s => s.to), ...(isNum(goal) ? [goal] : [])];
  const min = Math.min(...values), max = Math.max(...values);
  // The scale is zoomed, so the shade under every ledge has one depth. A fill down to the floor would
  // read as bars and make a 14% rise look tenfold.
  const shade = 40, above = key ? 40 : 80;
  const span = Math.max(max - min, Math.abs(initial) / 10) || (kind === "percent" ? .01 : 1);
  const step = 10 ** (Math.floor(Math.log10(span)) - 1);
  const slack = (span - (max - min)) / 2;
  const room = rounded(Math.floor((min - slack - span * shade / (height - above - shade)) / step) * step, kind);
  const floor = Math.min(min, min >= 0 ? Math.max(0, room) : room);
  const y = scaleLinear(floor, max + slack, height - 4, above);
  const bottom = y(floor);
  const named = steps.filter(s => !s.other && !s.gap);
  const biggest = named.reduce<ClimbStep | undefined>((a, s) => !a || Math.abs(s.value) > Math.abs(a.value) ? s : a, undefined);
  const reading = (s: ClimbStep) => s.gap ? "neutral" : tone(s.value, polarity);
  const color = (s: ClimbStep) => s.gap ? c.warning : s === biggest && s.value > 0 && polarity === "up-good"
    ? c.accent : reading(s) === "positive" ? c.positive : reading(s) === "negative" ? c.negative : c.compare;
  const ink = (s: ClimbStep) => s.gap ? c.warningInk : reading(s) === "positive" ? c.positiveInk : reading(s) === "negative" ? c.negativeInk : c.ink;
  const past = (s: ClimbStep) => isNum(goal) && (polarity === "down-good" ? s.to < goal : s.to > goal);
  const describe = (s: ClimbStep) => `${s.label} ${amount(s.value, true)}. Running total ${amount(s.to)}.`;
  const nav = usePlotNav(n, (x, py) => {
    const root = wrap.current;
    if (root && key) {
      const rect = root.getBoundingClientRect();
      const hit = root.ownerDocument.elementFromPoint(rect.left + x, rect.top + py);
      const index = hit?.closest("[data-step-label]")?.getAttribute("data-step-label");
      if (index != null) return Number(index);
    }
    return Math.floor((x - startWidth) / slot);
  }, 1, undefined, { values: () => steps.map(s => s.other || s.gap ? null : s.value) });
  useClearOutside(wrap, nav.setActive);
  const h = nav.active;
  const active = h == null ? undefined : steps[h];
  const left = (i: number) => startWidth + slot * i;
  const right = (i: number) => i === n - 1 ? width - 8 : left(i + 1);
  const ledge = (s: ClimbStep, i: number) => `V${y(s.to)} H${right(i)}`;
  const base = `M8,${y(initial)} H${left(0)}`;
  const total = (label: string, value: number, caption: string) => <div className="min-w-0">
    <div className="text-[13px] leading-5 text-wc-muted">{label === "Start" || label === "End" ? label + " total" : label + " " + caption}</div>
    <div className="text-[20px] leading-7 font-semibold tracking-tight @2xl:text-[28px] @2xl:leading-8">{amount(value)}</div>
  </div>;
  const label = (s: ClimbStep, i: number) => <div key={i} data-step-label={i}
    style={key ? undefined : { left: left(i), width: slot, top: y(s.to) }}
    className={key ? `flex min-h-8 items-center justify-between gap-2 border-t border-wc-grid ${s === active ? "bg-wc-surface-2" : ""}` :
      "absolute -translate-y-full px-2 pb-2 text-center"}>
    <span className={`block ${key ? "" : "mx-auto w-fit bg-wc-surface"} font-medium ${slot >= 150 && !key ? "text-[16px] leading-6" : "text-[13px] leading-5"}`}>
      {key && `${i + 1}. `}{s.label}
    </span>
    <span className={`block ${key ? "" : "mx-auto w-fit bg-wc-surface"} font-semibold tracking-tight ${key ? "text-[14px] leading-5" : tv ? "text-[28px] leading-8" : slot >= 150 ? "text-[24px] leading-8" : "text-[16px] leading-6"}`}
      style={{ color: ink(s) }}>{amount(s.value, true)}</span>
  </div>;
  return <div dir="ltr" className="tabular-nums">
    <div className="mb-2 grid grid-cols-2 items-center gap-2 @md:grid-cols-[1fr_auto_1fr]">
      {total(start.label, initial, "starting total")}
      <div className="col-span-2 row-start-2 text-center text-[13px] leading-5 text-wc-ink-2 @md:col-span-1 @md:col-start-2 @md:row-start-1">
        {isNum(goal) && <span><span aria-hidden className="mr-2 inline-block w-8 border-t border-dashed border-wc-axis align-middle" />Goal {amount(goal)}</span>}
        {steps.some(past) && <span className="ml-4 inline-block"><svg aria-hidden width="20" height="12" className="mr-2 inline-block align-middle">
          <rect width="20" height="12" fill={c.accentSoft} /><rect width="20" height="12" fill={`url(#${hatch})`} />
        </svg>{polarity === "down-good" ? "Under" : "Over"} goal</span>}
      </div>
      <div className="text-right">{total(end.label, final, "final total")}</div>
    </div>
    <div ref={wrap} {...nav.bind} onFocus={() => nav.setActive(i => i ?? 0)} role="group" aria-roledescription="contribution chart"
      aria-label={`${title}. Starting total ${amount(initial)}. Final total ${amount(final)}. ${biggest && biggest.value ? `Largest change: ${biggest.label} ${amount(biggest.value, true)}. ` : ""}Use arrows to explore contributions.`}>
      <svg aria-hidden width="100%" height={height} className="block">
        <defs><pattern id={hatch} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <path d="M0 0V8" stroke={c.accent} strokeOpacity=".38" strokeWidth="2" />
        </pattern>
        <linearGradient id={hatch + "shade"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={c.accent} stopOpacity=".24" /><stop offset="1" stopColor={c.accent} stopOpacity="0" />
        </linearGradient></defs>
        {[{ x: 8, to: startWidth, value: initial }, ...steps.map((s, i) => ({ x: left(i), to: right(i), value: s.to }))].map((s, i) =>
          <rect key={i} data-shade="" x={s.x} width={Math.max(0, s.to - s.x)} y={y(s.value)} height={shade} fill={`url(#${hatch}shade)`} />)}
        {isNum(goal) && <line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke={c.axis} strokeDasharray="5 5" />}
        <path d={base} stroke={c.compare} strokeWidth={4} fill="none" />
        {steps.map((s, i) => <g key={i}>
          {isNum(goal) && past(s) &&
            <rect x={left(i)} width={right(i) - left(i)} y={Math.min(y(goal),y(s.to))} height={Math.abs(y(goal) - y(s.to))} fill={`url(#${hatch})`} />}
          <path d={`M${left(i)},${y(s.from)} ${ledge(s,i)}`} data-climb-step={i} stroke={color(s)} fill="none" strokeLinejoin="round"
            strokeWidth={s === active ? 8 : s === biggest ? 6 : 4} data-wc-dash={s.value < 0 ? 2 : 1} strokeDasharray={s.gap ? "8 4" : undefined} />
          {s === active && <line x1={left(i)} x2={right(i)} y1={bottom} y2={bottom} stroke={c.ink} strokeWidth={2} />}
          {key && <text x={left(i) + slot / 2} y={y(s.to) - 12} textAnchor="middle" fontSize={13} fill={c.ink} stroke={c.surface} strokeWidth={4} paintOrder="stroke">{i + 1}</text>}
        </g>)}
        <circle cx={width - 8} cy={y(final)} r={6} stroke={c.surface} strokeWidth={2} fill={c.ink} />
        <circle cx={8} cy={y(initial)} r={5} fill={c.surface} stroke={c.ink} strokeWidth={2} />
      </svg>
      {steps.map(label)}
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4">
      <div data-readout="" className="min-h-6 text-[14px] leading-6 font-medium">
        {active ? describe(active) + (active.note ? " " + active.note : "") : `Net change ${amount(final - initial, true)}`}
      </div>
      <p className="text-[12px] leading-4 text-wc-muted">The axis starts at {amount(floor)}{floor !== 0 && ", not zero"}.</p>
      </div>
      <LiveRegion at={nav.pos} text={active ? describe(active) : ""} />
    </div>
  </div>;
}
