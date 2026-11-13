"use client";
// Several lines over time, 2 to 6 series (one works). Direct labels at the line ends, pushed apart
// by dodge(), with a thin leader back to the line; a legend only when the labels will not fit.
// highlight: one key stays in color, the rest go solid gray and thin (the ghost rule for lines:
// quieter, still 3:1, never opacity). Patterns gives each line its own dash via data-wc-dash.
// null is never 0: gaps="break" (default) stops the line, gaps="join" draws across, a note says which.
// The y axis follows the data; it reaches zero only when the data does or `zero` is set, and a note
// says when it does not. One tab stop. Left/Right move a period, Up/Down move between lines at that
// period (Up is the next higher value). H, L and S work on the chosen line. Long series use LTTB.
// States: loading, error, empty, single period (dots + note), sparse (2-3 periods: straight + markers).
import { useId, useState, type KeyboardEvent } from "react";
import { ChartCard, SparseNote, Tip, type StateProps } from "./ChartCard";
import { axisFormatter, fmt, fmtDate, timeTicks, type Grain, type NumKind } from "./format";
import { LiveRegion, nearestIndex, usePlotNav } from "./interaction";
import { c, cat, catPat, clamp, dodge, isNum, linePath, lttb, maxTicksFor, monotonePath, niceTicks, pickIndices, scaleLinear, sizeOf, useEntrance, useTween, useWidth, type Pt } from "./lib";

export type LineSeries = { key: string; label: string; values: (number | null)[] };
const MAX_LINES = 6;
// Same rhythms as [data-wc-dash] in tokens.css. Used always when a key must tell gray lines apart.
const DASH = ["", "8 4", "2 3", "10 3 2 3", "4 6", "14 4", "2 3 2 8", "1 6"];
const LineMark = ({ p, color, dash }: { p: number; color: string; dash?: string }) => (
  <svg width="16" height="6" aria-hidden className="shrink-0"><line data-wc-dash={catPat(p)} x1="0" x2="16" y1="3" y2="3" stroke={color} strokeWidth="2" strokeLinecap={dash ? "butt" : "round"} strokeDasharray={dash} /></svg>
);

export function LineChart({
  title, subtitle, dates, series, grain = "month", kind = "number", highlight, zero = false, gaps = "break", height = 280, source, ...state
}: StateProps & {
  title: string;
  subtitle?: string;
  /** Evenly spaced periods, oldest first. Each series has one value per date. */
  dates: (Date | string)[];
  series: LineSeries[];
  grain?: Grain;
  kind?: NumKind;
  /** Key of the one line to keep in color. */
  highlight?: string;
  /** Force the y axis to include zero. */
  zero?: boolean;
  /** "break" stops a line at a null, "join" draws across it. */
  gaps?: "break" | "join";
  height?: number;
  source?: string;
}) {
  const ds = dates.map((d) => (d instanceof Date ? d : new Date(d)));
  const n = ds.length;
  const empty = n === 0 || !series.some((s) => s.values.some(isNum));
  const table = !empty ? {
    caption: `${title}, by ${grain}`,
    columns: ["Period", ...series.map((s) => s.label)],
    rows: ds.map((d, t) => [fmtDate(d, grain), ...series.map((s) => fmt(s.values[t], kind, { compact: false }))]),
  } : undefined;
  return (
    <ChartCard title={title} subtitle={subtitle} source={source} table={table} empty={empty} skeleton="line" bodyHeight={height + 24} keys="Up, Down change line. S plays sound." {...state}>
      <Plot title={title} ds={ds} series={series.slice(0, MAX_LINES)} extra={Math.max(0, series.length - MAX_LINES)} grain={grain} kind={kind} highlight={highlight} zero={zero} gaps={gaps} height={height} />
    </ChartCard>
  );
}

// Its own component so it mounts with the data: useWidth then measures the real plot after a load.
function Plot({ title, ds, series, extra, grain, kind, highlight, zero, gaps, height }: {
  title: string; ds: Date[]; series: LineSeries[]; extra: number; grain: Grain; kind: NumKind; highlight?: string; zero: boolean; gaps: "break" | "join"; height: number;
}) {
  const cid = useId().replace(/:/g, "");
  const hintId = `${cid}-hint`;
  const [wrap, width] = useWidth<HTMLDivElement>(560);
  const size = sizeOf(width);
  const n = ds.length, P = series.length;
  const val = (p: number, t: number) => { const v = series[p].values[t]; return isNum(v) ? v : null; };
  const lines = series.map((_, p) => p);
  const lastAt = lines.map((p) => { for (let t = n - 1; t >= 0; t--) if (val(p, t) != null) return t; return -1; });
  const firstAt = lines.map((p) => ds.findIndex((_, t) => val(p, t) != null));
  const known = lines.flatMap((p) => ds.flatMap((_, t) => val(p, t) ?? []));
  const drawV = useTween(lines.flatMap((p) => ds.map((_, t) => val(p, t) ?? 0)), { from: "target" });
  const reveal = useEntrance();
  const settled = drawV.length === P * n; // one frame after a new period, before the tween snaps

  // Lines may zoom. Pad a flat series so it does not snap down to zero inside niceTicks.
  let lo = Math.min(...known), hi = Math.max(...known);
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (lo === hi) { const pad = Math.abs(lo) * 0.1 || 1; lo -= pad; hi += pad; }
  const padT = 14, padB = 36, plotH = height - padT - padB;
  const ticks = niceTicks(lo, hi, plotH < 170 ? 3 : 4);
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const fmtAxis = axisFormatter(ticks, kind);
  const truncated = yMin > 0 || yMax < 0;
  const y = scaleLinear(yMin, yMax, padT + plotH, padT);

  // Labels live in a right gutter: name and value when wide, name alone when not, a legend last.
  const chW = (s: string) => s.length * 6.8;
  // Only a line with a reading at the last period sits in the gutter. One that stopped early is
  // named at its own last point with that date, so an old value never reads as current.
  const current = lines.filter((p) => lastAt[p] === n - 1);
  const stopped = lines.filter((p) => lastAt[p] >= 0 && lastAt[p] < n - 1);
  const endText = (p: number, withVal: boolean) => (withVal ? `${fmt(val(p, n - 1), kind)} ${series[p].label}` : series[p].label);
  const widest = (withVal: boolean) => Math.max(0, ...current.map((p) => chW(endText(p, withVal))));
  const withVal = size !== "sm" && widest(true) <= width * 0.3;
  const fits = widest(withVal) <= width * 0.36 && current.length * 16 <= plotH;
  const axisW = size === "sm" ? 40 : 48;
  const gutter = fits ? widest(withVal) + 14 : 8;
  const plotW = Math.max(40, width - axisW - gutter);
  const right = axisW + plotW;
  const x = (t: number) => axisW + (n <= 1 ? plotW / 2 : (t / (n - 1)) * plotW);

  const hi0 = highlight != null ? series.findIndex((s) => s.key === highlight) : -1;
  const [picked, setPicked] = useState<number | null>(null);
  const home = hi0 >= 0 ? hi0 : Math.max(0, lastAt.findIndex((t) => t >= 0));
  const valuesOf = (p: number) => ds.map((_, t) => val(p, t));
  const nav = usePlotNav(n, (px) => nearestIndex(clamp(px - axisW, 0, plotW), plotW, n), 1,
    () => valuesOf(picked ?? home).filter(isNum), { values: () => valuesOf(picked ?? home) });
  const h = nav.active != null && nav.active < n ? nav.active : null;
  const sel = h == null ? null : picked;
  // High to low at one period. Series with no reading there sort last.
  const orderAt = (t: number) => [...lines].sort((a, b) => (val(b, t) ?? -Infinity) - (val(a, t) ?? -Infinity));
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const t = h ?? n - 1;
      if (h == null) nav.setActive(t);
      const order = orderAt(t).filter((p) => val(p, t) != null);
      if (!order.length) return;
      const k = order.indexOf(picked ?? home);
      if (picked == null) setPicked(order[Math.max(0, k)]);
      else setPicked(order[clamp(k + (e.key === "ArrowUp" ? -1 : 1), 0, order.length - 1)]);
      return;
    }
    if (e.key === "Escape") setPicked(null);
    nav.bind.onKeyDown(e);
  };

  const keyed = !fits && hi0 >= 0; // gray lines with no end labels: dashes must name them
  const dashOf = (p: number) => (keyed && p !== hi0 ? DASH[catPat(p) - 1] || undefined : undefined);
  const colorOf = (p: number) => (hi0 < 0 ? cat(p) : p === hi0 ? c.accent : p === sel ? cat(p) : c.compare);
  const widthOf = (p: number) => (p === hi0 || p === sel ? 2.5 : hi0 >= 0 ? 1.5 : 2);
  const strong = (p: number) => p === hi0 || p === sel;
  const drawOrder = [...lines].sort((a, b) => Number(strong(a)) - Number(strong(b)));

  const dense = n > plotW * 2;
  const sparse = n < 4;
  const runs = (p: number) => {
    const out: number[][] = [[]];
    ds.forEach((_, t) => {
      if (val(p, t) != null) out[out.length - 1].push(t);
      else if (gaps === "break" && out[out.length - 1].length) out.push([]);
    });
    return out.filter((r) => r.length);
  };
  const pt = (p: number, t: number): Pt => [x(t), y(settled ? drawV[p * n + t] : val(p, t) ?? 0)];
  const pathOf = (p: number, run: number[]) => {
    if (dense && run.length > 3) return linePath(lttb(run.map((t) => val(p, t) as number), Math.max(3, Math.round((run.length / n) * plotW * 1.5))).map((k) => pt(p, run[k])));
    const pts = run.map((t) => pt(p, t));
    return sparse || pts.length < 4 ? linePath(pts) : monotonePath(pts);
  };

  // End labels are placed from final values, so nudged labels hold still while a line tweens.
  const placed = dodge(current.map((p) => y(val(p, n - 1) as number)), 16, padT + 4, padT + plotH);
  const labelY = new Map(current.map((p, i) => [p, placed[i]]));

  const maxT = maxTicksFor(plotW, size === "sm" ? 64 : 76);
  const xTicks = pickIndices(n, maxT);
  const tickLabels = timeTicks(xTicks.map((t) => ds[t]), grain);

  const missing = known.length < P * n ? P * n - known.length : 0;
  const silent = lines.filter((p) => lastAt[p] < 0).map((p) => series[p].label);
  const top = current.length ? current.reduce((a, b) => ((val(b, n - 1) as number) > (val(a, n - 1) as number) ? b : a)) : -1;
  const moved = lines.filter((p) => lastAt[p] >= 0).filter((p) => lastAt[p] > firstAt[p]).map((p) => ({ p, d: (val(p, lastAt[p]) as number) - (val(p, firstAt[p]) as number) }));
  const rise = moved.length ? moved.reduce((a, b) => (b.d > a.d ? b : a)) : null;
  const summary = `${title}. ${P} line${P === 1 ? "" : "s"}, ${n} ${grain}${n === 1 ? "" : "s"} from ${fmtDate(ds[0], grain)} to ${fmtDate(ds[n - 1], grain)}.${top >= 0 ? ` Highest at the end: ${series[top].label}, ${fmt(val(top, n - 1), kind)}.` : ""}${stopped.length ? ` Stopped early: ${stopped.map((p) => series[p].label).join(", ")}.` : ""}${rise && rise.d > 0 ? ` Biggest rise: ${series[rise.p].label}, up ${fmt(rise.d, kind)}.` : ""}`;
  const rows = h == null ? [] : orderAt(h).map((p) => ({ p, v: val(p, h) }));
  const live = h == null ? "" : sel != null
    ? `${series[sel].label}, ${fmtDate(ds[h], grain)}: ${val(sel, h) == null ? "no data" : fmt(val(sel, h), kind)}`
    : `${fmtDate(ds[h], grain)}: ${rows.map((r) => `${series[r.p].label} ${r.v == null ? "no data" : fmt(r.v, kind)}`).join(", ")}`;
  const lineAt = sel != null && h != null ? `line ${orderAt(h).indexOf(sel) + 1} of ${P}` : "";

  return (
    <>
      {!fits && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-wc-muted">
          {lines.map((p) => <li key={series[p].key} className="flex items-center gap-1.5"><LineMark p={p} color={colorOf(p)} dash={dashOf(p)} />{series[p].label}</li>)}
        </ul>
      )}
      <div
        ref={wrap} {...nav.bind} onKeyDown={onKeyDown} onBlur={() => { nav.bind.onBlur(); setPicked(null); }}
        role="group" aria-roledescription="line chart" aria-label={summary} aria-describedby={hintId} style={{ ...nav.bind.style, height }}
      >
        <span id={hintId} className="sr-only">Left and right arrow keys move a period. Up and down arrow keys move between lines. H and L jump to the chosen line's high and low. Press S to hear it.</span>
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          <defs><clipPath id={`clip-${cid}`}><rect x={axisW - 8} y={0} width={(plotW + 16) * reveal} height={height} /></clipPath></defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={axisW} x2={right} y1={y(t)} y2={y(t)} stroke={t === 0 ? c.axis : c.grid} />
              <text x={axisW - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill={c.muted} className="tabular-nums">{fmtAxis(t)}</text>
            </g>
          ))}
          <g clipPath={`url(#clip-${cid})`}>
            {drawOrder.map((p) => {
              const col = colorOf(p), rs = runs(p);
              return (
                <g key={series[p].key}>
                  {rs.filter((r) => r.length > 1).map((r) => (
                    <path key={r[0]} data-wc-dash={catPat(p)} d={pathOf(p, r)} fill="none" stroke={col} strokeWidth={widthOf(p)} strokeLinejoin="round" strokeLinecap={dashOf(p) ? "butt" : "round"} strokeDasharray={dashOf(p)} />
                  ))}
                  {/* A lone reading, or every reading when there are too few for a line to read. */}
                  {rs.flatMap((r) => (sparse || r.length === 1 ? r : [])).map((t) => { const q = pt(p, t); return <circle key={t} cx={q[0]} cy={q[1]} r={n === 1 ? 5 : 3.5} fill={col} stroke={c.surface} strokeWidth="1.5" />; })}
                </g>
              );
            })}
          </g>

          {stopped.map((p) => {
            const [ex, ey] = pt(p, lastAt[p]);
            const text = `${series[p].label}, to ${timeTicks([ds[lastAt[p]]], grain)[0].label}`;
            const flip = ex + chW(text) + 8 > right;
            return (
              <g key={series[p].key} data-wc-stopped="">
                {!sparse && <circle cx={ex} cy={ey} r="3" fill={colorOf(p)} />}
                <text x={ex + (flip ? -6 : 6)} y={ey - 7} textAnchor={flip ? "end" : "start"} fontSize="12" fontWeight={strong(p) ? 600 : 500} fill={strong(p) ? c.ink : c.ink2} stroke={c.surface} strokeWidth={3} paintOrder="stroke">{text}</text>
              </g>
            );
          })}
          {fits && drawOrder.filter((p) => lastAt[p] === n - 1).map((p) => {
            const [ex, ey] = pt(p, n - 1);
            const ly = labelY.get(p) as number;
            const text = series[p].label, value = withVal ? fmt(val(p, n - 1), kind) : "";
            return (
              <g key={series[p].key} data-wc-end="">
                {Math.abs(ly - ey) > 2 && <line x1={ex} x2={right + 6} y1={ey} y2={ly} stroke={colorOf(p)} strokeWidth="1" />}
                {!sparse && <circle cx={ex} cy={ey} r="3" fill={colorOf(p)} />}
                <text x={right + 10} y={ly + 4} fontSize="12" fontWeight={strong(p) ? 600 : 500} fill={strong(p) ? c.ink : c.ink2} className="tabular-nums">
                  {value && <tspan fontWeight={600} fill={c.ink}>{value} </tspan>}{text}
                </text>
              </g>
            );
          })}

          {h != null && (
            <g>
              <line x1={x(h)} x2={x(h)} y1={padT} y2={padT + plotH} stroke={c.axis} />
              {lines.filter((p) => val(p, h) != null).map((p) => { const q = pt(p, h); return <circle key={p} cx={q[0]} cy={q[1]} r={p === sel ? 5.5 : 4} fill={colorOf(p)} stroke={c.surface} strokeWidth="2" />; })}
            </g>
          )}

          {xTicks.map((t, k) => {
            const anchor = n > 1 && t === 0 ? "start" : n > 1 && t === n - 1 ? "end" : "middle";
            return (
              <g key={t} fontSize="12" textAnchor={anchor} fill={t === h ? c.ink : c.muted} fontWeight={t === h ? 600 : 400}>
                <text x={x(t)} y={padT + plotH + 18}>{tickLabels[k].label}</text>
                {tickLabels[k].sub && <text x={x(t)} y={padT + plotH + 32} fill={c.muted} fontWeight={400}>{tickLabels[k].sub}</text>}
              </g>
            );
          })}
        </svg>

        {h != null && (
          <Tip x={x(h)} y={padT} bound={width}>
            <div className="mb-1 text-[12px] text-wc-tip-muted">{fmtDate(ds[h], grain)}</div>
            {rows.map(({ p, v }) => (
              <div key={p} data-wc-tip-row="" className="flex items-center gap-2 py-0.5">
                <LineMark p={p} color={colorOf(p)} dash={dashOf(p)} />
                <span className={p === sel ? "font-medium" : "text-wc-tip-muted"}>{series[p].label}</span>
                <b className="ml-auto pl-3 font-medium">{v == null ? "n/a" : fmt(v, kind, { compact: false })}</b>
              </div>
            ))}
          </Tip>
        )}
        <LiveRegion at={[nav.pos, lineAt].filter(Boolean).join(", ")} text={live} />
      </div>
      {missing > 0 && <SparseNote>{missing} of {P * n} readings {missing === 1 ? "is" : "are"} missing. {gaps === "break" ? "Lines break at the gaps" : "Lines join across the gaps"}, and View data shows them.</SparseNote>}
      {silent.length > 0 && <SparseNote>No readings for {silent.join(", ")}.</SparseNote>}
      {extra > 0 && <SparseNote>Showing the first {P} lines of {P + extra}. View data has them all. Try small multiples for this many.</SparseNote>}
      {truncated && <SparseNote>The axis {yMin > 0 ? `starts at ${fmtAxis(yMin)}` : `stops at ${fmtAxis(yMax)}`}, not zero.</SparseNote>}
      {n === 1 && <SparseNote>One period so far. Lines appear after the next update.</SparseNote>}
      {n > 1 && sparse && <SparseNote>Only {n} periods so far, so each reading is marked.</SparseNote>}
    </>
  );
}
