"use client";
import { useCallback, useId, useRef, useState } from "react";
import { ChartCard, type StateProps } from "./ChartCard";
import { baselineTicks, compareRow, exact, type BaselineGroup } from "./dashboard";
import { axisFormatter, fmtDelta, tone, type NumKind, type Polarity } from "./format";
import { LiveRegion, usePlotNav } from "./interaction";
import { c, isNum, scaleLinear, useClearOutside } from "./lib";

export interface BaselineBarsProps extends StateProps {
  title: string;
  subtitle?: string;
  source?: string;
  actualLabel?: string;
  groups: BaselineGroup[];
  /** Zero-based row across the groups in display order. */
  highlight?: number;
  /** Rows to mark in red, same order. Match the page's "Needs attention" list. Defaults to every row that moved the wrong way. */
  flagged?: number[];
  kind?: NumKind;
  polarity?: Polarity;
}

export function BaselineBars({ title, subtitle, source, actualLabel = "Actual", groups, highlight, flagged,
  kind = "currency", polarity = "up-good", ...state }: BaselineBarsProps) {
  const pattern = useId().replace(/:/g, "");
  const unit = kind === "currency" ? "Dollars" : "Amount";
  const show = (value: number | null) => exact(value, kind);
  const [percent, setPercent] = useState(false);
  // All groups share the same grid. Measure its scale directly, including after a retry.
  const [rail, setRail] = useState(240);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const update = () => setRail(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const rows = groups.flatMap(group => group.rows.map(row => ({ ...row, group, ...compareRow(row, kind) })));
  const pct = (r: typeof rows[number]) => r.isNew ? "New" : fmtDelta(r.percent, "percent", { decimals: 1 });
  const change = (r: typeof rows[number]) => percent ? pct(r) : exact(r.dollars, kind, true);
  const values = rows.map(r => percent ? r.percent : r.dollars);
  // Give the two end labels their own half-slots. Coarsen long scales before they have to wrap.
  const axis = (ticks: number[]) => {
    const points = !percent && kind === "percent";
    const format = axisFormatter(points ? ticks.map(t => t * 100) : ticks, percent ? "percent" : points ? "number" : kind,
      { compact: !percent && !points && ticks.some(v => Math.abs(v) >= 1000) });
    return { ticks, labels: ticks.map(t => points ? format(t * 100) + (Math.abs(Math.round(t * 1e6)) === 1e4 ? " pt" : " pts") : t === 0 && !percent ? show(0) : format(t)) };
  };
  let scale = axis(baselineTicks(values));
  for (const count of [3, 2, 1]) {
    const widest = Math.max(...scale.labels.map(label => label.length));
    if (widest * 9 <= rail / (2 * (scale.ticks.length - 1))) break;
    scale = axis(baselineTicks(values, count));
  }
  const { ticks, labels } = scale;
  const tickColumns = Array.from(ticks, (_, i) => i === 0 || i === ticks.length - 1 ? "minmax(0,1fr)" : "minmax(0,2fr)").join(" ");
  const x = scaleLinear(ticks[0], ticks[ticks.length - 1], 0, 100);
  const zero = x(0);
  const biggest = values.reduce<number>((best, v, i) =>
    isNum(v) && (best < 0 || Math.abs(v) > Math.abs(values[best]!)) ? i : best, -1);
  const benchmark = [...new Set(rows.map(r => r.group.comparedWith))].join(" / ");
  const table = {
    caption: title, scroll: "wide" as const, columns: ["Item", actualLabel, kind === "percent" ? "Points" : unit, "Percent", benchmark, "Group"],
    rows: rows.map(r => [r.label, show(r.actual), exact(r.dollars, kind, true), pct(r), show(r.base), `${r.group.label} vs. ${r.group.comparedWith}`]),
    sortValues: { 1: rows.map(r => r.actual), 2: rows.map(r => r.dollars), 3: rows.map(r => r.percent), 4: rows.map(r => r.base) },
  };
  const toggle = <div role="group" aria-label="Measure change in" className="flex gap-1 rounded-wc-tip bg-wc-track p-1">
    {[unit, "Percent"].map((name, i) => <button type="button" key={name} aria-pressed={percent === !!i}
      className="min-h-8 rounded-lg px-2 text-[13px] leading-5 font-medium text-wc-ink-2 hover:text-wc-accent-ink focus-visible:outline-2 focus-visible:outline-wc-focus active:bg-wc-surface-2 aria-pressed:bg-wc-surface aria-pressed:text-wc-ink aria-pressed:shadow-[var(--wc-shadow-card)] forced-colors:aria-pressed:outline-2 @md:px-4"
      onClick={() => setPercent(!!i)}>{name}</button>)}
  </div>;
  const plot = useRef<HTMLDivElement>(null);
  const nav = usePlotNav(rows.length, (_, py) => {
    const root = plot.current;
    if (!root) return null;
    const y = py + root.getBoundingClientRect().top;
    for (const el of root.querySelectorAll<HTMLElement>("[data-base-row]")) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= y && y < rect.bottom) return Number(el.dataset.baseRow);
    }
    return null;
  }, 1, undefined, { values: () => values });
  useClearOutside(plot, nav.setActive);
  const h = nav.active;
  const selected = h == null ? null : rows[h];
  const describe = selected ? `${selected.group.label}, ${selected.label}. ${actualLabel} ${show(selected.actual)}, compared with ${selected.group.comparedWith} ${show(selected.base)}. Change ${change(selected)}.` : "";
  const columns = "grid grid-cols-2 items-center gap-x-3 px-2 @min-[660px]:gap-x-6 @min-[660px]:grid-cols-[18%_13%_minmax(0,1fr)_13%_12%]";
  let index = 0;
  return (
    <ChartCard {...state} title={title} subtitle={subtitle} source={source} table={table} empty={!rows.length}
      skeleton="rows" bodyHeight={Math.max(192, rows.length * 48 + groups.length * 64)}
      action={rows.length && (!state.status || state.status === "ready") ? toggle : undefined}
      className="@max-[760px]:[&_thead_th:nth-child(-n+3)]:w-[104px] [&>header]:flex-wrap [&>header]:items-center [&>header]:gap-2 [&>header_h3_span]:whitespace-normal [&>footer]:flex-wrap [overflow-wrap:anywhere]">
      {polarity === "down-good" && <p className="mb-2 text-[13px] leading-5 text-wc-muted">Lower is better.</p>}
      {kind === "percent" && <p className="mb-2 text-[13px] leading-5 text-wc-muted">{percent ? "Relative change from the comparison rate." : "Rate differences in percentage points."}</p>}
      <div ref={plot} {...nav.bind} onFocus={() => nav.setActive(i => i ?? 0)} dir="ltr" role="group" aria-roledescription="diverging bars"
        aria-label={`${title}. ${biggest < 0 ? "" : `Largest change: ${rows[biggest].label} ${change(rows[biggest])}. `}Use arrows to explore rows.`}>
        {groups.map((group, g) => group.rows.length > 0 && <div key={g} data-comparison={group.comparedWith}
          className="mb-6 border-t border-wc-hairline pt-4 text-[13px] leading-5 tabular-nums last-of-type:mb-0 @min-[960px]:text-[16px] @min-[960px]:leading-6">
          <h4 className="mb-3 text-[16px] leading-6 font-medium tracking-tight @min-[960px]:text-[20px] @min-[960px]:leading-7">
            {group.label} <span className="text-wc-ink-2">compared with {group.comparedWith}</span>
          </h4>
          <div aria-hidden className={`${columns} mb-1 text-[12px] leading-4 text-wc-muted`}>
            <span className="hidden @min-[660px]:block">{group.label}</span>
            <span className="hidden text-right first-letter:uppercase @min-[660px]:block">{group.comparedWith}</span>
            <div ref={index === 0 ? measure : undefined} className="col-span-2 grid @min-[660px]:col-span-1" style={{ gridTemplateColumns: tickColumns }}>
              {labels.map((label, j) => <span key={j} data-scale-label=""
                className="text-center first:text-left last:text-right">{label}</span>)}
            </div>
            <span className="hidden text-right @min-[660px]:block">{actualLabel}</span>
            <span className="hidden text-right @min-[660px]:block">vs. {group.comparedWith}</span>
          </div>
          {group.rows.map(() => {
            const i = index++, r = rows[i], value = values[i];
            const focus = highlight === i;
            const sign = r.dollars == null ? "neutral" : tone(r.dollars, polarity);
            const fill = focus ? c.accent : sign === "positive" ? c.positive : sign === "negative" ? c.negative : c.compare;
            const ink = sign === "positive" ? c.positiveInk : sign === "negative" ? c.negativeInk : c.ink;
            const flag = sign === "negative" && (!flagged || flagged.includes(i));
            const strong = focus || flag;
            const size = isNum(value) && value !== 0 ? Math.max(Math.abs(x(value) - zero), 150 / Math.max(rail, 1)) : 0;
            const mark = { x: (isNum(value) && value < 0 ? zero - size : zero) + "%", width: size + "%",
              y: focus ? "20%" : strong ? "25%" : "33.33%", height: focus ? "60%" : strong ? "50%" : "33.33%" };
            return <div key={i} data-base-row={i} data-highlight={focus || undefined} data-tone={sign}
              style={{ background: h === i ? c.surface2 : focus ? c.accentSoft : flag ? c.negativeSoft : undefined }}
              className={`${columns} min-h-12 gap-y-1 border-t border-wc-grid py-2 @min-[660px]:py-0 ${h === i ? "bg-wc-surface-2 outline-1 outline-wc-axis" : ""}`}>
              <span className={strong || h === i ? "text-[16px] font-semibold leading-6" : "font-medium text-wc-ink-2"}>{r.label}</span>
              <span className="row-start-3 text-[12px] leading-4 text-wc-ink-2 @min-[660px]:row-auto @min-[660px]:text-right @min-[660px]:text-[13px] @min-[960px]:text-[16px]">
                <span className="inline-block first-letter:uppercase @min-[660px]:hidden">{group.comparedWith}</span> {show(r.base)}
              </span>
              <svg width="100%" aria-hidden className="col-span-2 row-start-2 h-4 overflow-visible @min-[660px]:col-span-1 @min-[660px]:row-auto @min-[660px]:h-12">
                {ticks.map(t => <line key={t} x1={x(t) + "%"} x2={x(t) + "%"} y1="0" y2="100%" stroke={t === 0 ? c.axis : c.grid} strokeDasharray={t === 0 ? undefined : "3 3"} />)}
                {size > 0 && <>
                  <rect data-change="" {...mark} fill={fill} className="forced-color-adjust-none" />
                  <defs><pattern id={pattern + i} width="6" height="6" patternUnits="userSpaceOnUse">
                    <path d={sign === "negative" ? "M0 0L6 6" : "M0 6L6 0"} stroke={c.surface} strokeWidth="1.5" />
                  </pattern></defs>
                  <rect {...mark} fill={`url(#${pattern + i})`} className="hidden [[data-wc-patterns]_&]:block" />
                </>}
                {value === 0 && <circle cx={zero + "%"} cy="50%" r={3} fill={c.surface} stroke={c.ink} />}
              </svg>
              <span className="col-start-2 row-start-3 text-right text-[12px] leading-4 text-wc-ink-2 @min-[660px]:col-auto @min-[660px]:row-auto @min-[660px]:text-[13px] @min-[660px]:font-medium @min-[660px]:text-wc-ink @min-[960px]:text-[16px]">
                <span className="@min-[660px]:hidden">{actualLabel} </span>{show(r.actual)}
              </span>
              <span className={`col-start-2 row-start-1 text-right @min-[660px]:col-auto @min-[660px]:row-auto ${strong ? "text-[16px] font-semibold leading-6" : "font-medium"}`} style={{ color: ink }}>{change(r)}</span>
            </div>;
          })}
        </div>)}
        <LiveRegion at={nav.pos} text={describe} />
      </div>
      <div aria-live="polite" className="sr-only">{percent ? "Change in percent" : "Change in " + unit.toLowerCase()}</div>
    </ChartCard>
  );
}
