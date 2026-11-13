"use client";
// Trend over time: one accent line with a soft area, an optional gray comparison line, a target
// line, annotations, event markers, a forecast range and an uncertainty band (low/high per point).
// Direct labels at the line ends instead of a legend. Long series (thousands of points) are drawn
// with LTTB downsampling; the table, tooltip and keys still use every point. Press S to hear it.
// States: loading, error, empty (0 points), single point (dot + note), sparse (2-3 points: straight
// segments with markers). Keyboard, touch and a table fallback built in.
// compareIs="series": the compare line is another series, not a past period, so a percent gap would
// mean nothing. The delta pills go and the hero prints its latest value instead.
import { useId } from "react";
import { ChartCard, DeltaPill, SparseNote, Stat, Tip, TipRow, type StateProps } from "./ChartCard";
import { axisFormatter, fmt, fmtDate, pctChange, timeTicks, type Grain, type NumKind, type Polarity } from "./format";
import { LiveRegion, usePlotNav } from "./interaction";
import { c, isNum, linePath, lttb, maxTicksFor, monotonePath, niceTicks, pickIndices, scaleLinear, sizeOf, soft, useTween, useWidth, type Pt } from "./lib";

/** value: null for a missing reading; the line joins across it and the table shows "n/a".
 *  low/high: an uncertainty band (forecast range, confidence interval). Say what it is in bandLabel. */
export type TrendPoint = { date: Date | string; value: number | null; compare?: number | null; low?: number | null; high?: number | null };

export function TrendAreaChart({
  title, subtitle, data: raw, grain = "month", kind = "number", polarity = "up-good",
  valueLabel = "This period", compareLabel = "Last period", compareIs = "period",
  target, annotations: annIn = [], events: evIn = [], forecastFrom: ffIn, bandLabel = "Likely range", height = 240, source, ...state
}: StateProps & {
  title: string;
  subtitle?: string;
  data: TrendPoint[];
  grain?: Grain;
  kind?: NumKind;
  polarity?: Polarity;
  valueLabel?: string;
  compareLabel?: string;
  /** "series" when compare is a different series (coal vs solar), not a prior period. */
  compareIs?: "period" | "series";
  /** Horizontal reference line: a goal, budget or benchmark. */
  target?: { value: number; label: string };
  /** Short notes pinned to points. Keep to 1-2. on: "compare" pins to the compare line. */
  annotations?: { index: number; text: string; on?: "value" | "compare" }[];
  /** Vertical rules for dated events (launch, outage, price change). Keep to 1-3. */
  events?: { index: number; text: string }[];
  /** Index where actuals end and forecast begins. Drawn dashed in a shaded range. */
  forecastFrom?: number;
  /** Plain words for the low/high band, e.g. "80% forecast range". Printed on the chart. */
  bandLabel?: string;
  height?: number;
  source?: string;
}) {
  const gid = useId().replace(/:/g, "");
  const hintId = `${gid}-hint`;
  const [wrap, width] = useWidth<HTMLDivElement>(560);
  const size = sizeOf(width);
  // Readings with no value are not drawn (never plotted as 0). The line joins across them, a note
  // says so, and the table keeps every row. Each kept reading sits at its raw position on the time
  // axis, so a gap keeps its width. Raw indices (notes, events, forecast) map to kept rows.
  const kept = raw.map((d, i) => (isNum(d.value) ? i : -1)).filter((i) => i >= 0);
  const data = kept.map((i) => raw[i]) as (TrendPoint & { value: number })[];
  const at = (i: number) => kept.findIndex((k) => k >= i);
  const dropped = raw.length - kept.length;
  const n = data.length;
  const pins = annIn.map((a) => ({ ...a, index: at(a.index) })).filter((a) => a.index >= 0);
  // A compare note needs a compare reading. Without one it drops (a note says so), never moving
  // to the other line.
  const annotations = pins.filter((a) => a.on !== "compare" || isNum(data[a.index]?.compare));
  const events = evIn.map((e) => ({ ...e, index: at(e.index) })).filter((e) => e.index >= 0);
  // Forecast maps backward: the last actual is the last kept reading at or before ffIn, so a real
  // actual is never drawn or labeled as forecast.
  const forecastFrom = ffIn != null ? Math.max(0, kept.filter((k) => k <= ffIn).length - 1) : undefined;
  // No reading at or before the forecast start: every point is forecast, so none is called actual.
  const noActual = ffIn != null && n > 0 && kept[0] > ffIn;
  const toDate = (d: TrendPoint) => (d.date instanceof Date ? d.date : new Date(d.date));
  const dates = data.map(toDate);
  // The compare line joins across missing readings, like the value line. Table and tooltip say n/a.
  const cmpIdx = data.flatMap((d, i) => (isNum(d.compare) ? [i] : []));
  const hasCmp = cmpIdx.length > 0;
  const cmpGaps = hasCmp ? n - cmpIdx.length : 0;
  const lastCmp = cmpIdx[cmpIdx.length - 1] ?? -1;
  const vsSeries = hasCmp && compareIs === "series";

  const settled: number[] = [...data.map((d) => d.value), ...(hasCmp ? data.map((d) => (isNum(d.compare) ? d.compare : d.value)) : [])];
  const tweened = useTween(settled);
  // The tween lags a render when data grows (loading to loaded), so never index stale arrays.
  const vals = tweened.length === settled.length ? tweened : settled;
  const v = vals.slice(0, n);
  const cv = hasCmp ? vals.slice(n) : [];

  const axisW = size === "sm" ? 40 : 48;
  const padT = 18, padB = 36;
  const plotW = Math.max(40, width - axisW);
  const plotH = height - padT - padB;
  const hasBand = data.some((d) => d.low != null && d.high != null);
  const all = [...data.map((d) => d.value), ...cmpIdx.map((i) => data[i].compare as number), ...(hasBand ? data.flatMap((d) => [d.low ?? d.value, d.high ?? d.value]) : []), target?.value ?? 0];
  const lo = Math.min(0, ...all);
  const ticks = niceTicks(lo, Math.max(...all, 0) * 1.04, plotH < 170 ? 3 : 4);
  const yMin = ticks[0], yMax = ticks[ticks.length - 1];
  const fmtAxis = axisFormatter(ticks, kind);
  const y = scaleLinear(yMin, yMax, padT + plotH, padT);
  const x = (i: number) => (n <= 1 || raw.length <= 1 ? plotW / 2 : (kept[i] / (raw.length - 1)) * plotW);
  // Nearest kept reading to a pointer x (binary search on raw position).
  const nearestKept = (px: number) => {
    if (n <= 1) return n ? 0 : null;
    const rp = Math.min(1, Math.max(0, px / plotW)) * (raw.length - 1);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (kept[m] <= rp) lo = m; else hi = m; }
    return Math.abs(kept[lo] - rp) <= Math.abs(kept[hi] - rp) ? lo : hi;
  };

  const nav = usePlotNav(n, nearestKept, 1, () => data.map((d) => d.value), { marks: () => [...annotations, ...events].map((a) => a.index) });
  const h = nav.active;

  const lastActual = forecastFrom != null ? Math.min(forecastFrom, n - 1) : n - 1;
  const latest = data[lastActual];
  const baseline = hasCmp ? latest?.compare ?? null : data[0]?.value ?? null;
  const hasBase = !hasCmp || isNum(latest?.compare); // no compare reading at the latest point: no pill
  // The newest compare reading the hero may show: never past the last actual.
  const heroC = cmpIdx.filter((i) => i <= lastActual).pop() ?? -1;
  const heroCmp = heroC >= 0 ? data[heroC].compare as number : null;
  const delta = latest && baseline != null && n > 1 ? pctChange(latest.value, baseline) : null;

  const table = n ? {
    caption: `${title}, by ${grain}`,
    columns: ["Period", valueLabel, ...(hasCmp ? [compareLabel] : []), ...(hasBand ? [bandLabel] : [])],
    rows: raw.map((d, i) => [fmtDate(toDate(d), grain) + (ffIn != null && i > ffIn ? " (forecast)" : ""), fmt(d.value as number, kind, { compact: false }), ...(hasCmp ? [fmt(d.compare as number, kind, { compact: false })] : []), ...(hasBand ? [d.low != null && d.high != null ? `${fmt(d.low, kind, { compact: false })} to ${fmt(d.high, kind, { compact: false })}` : ""] : [])]),
  } : undefined;

  const summary = n
    ? `${title}. ${dropped ? `${n} readings of ${raw.length} ${grain}s` : `${n} ${grain}s`} from ${fmtDate(dates[0], grain)} to ${fmtDate(dates[n - 1], grain)}. Latest ${fmt(latest.value, kind)}. Low ${fmt(Math.min(...data.map((d) => d.value)), kind)}, high ${fmt(Math.max(...data.map((d) => d.value)), kind)}. ${n > 1 ? (latest.value > data[0].value ? "Up" : latest.value < data[0].value ? "Down" : "Flat") + " since the start." : ""}${vsSeries ? ` ${compareLabel}, latest ${fmt(heroCmp, kind)}.` : ""}`
    : title;

  const pts: Pt[] = v.map((val, i) => [x(i), y(val)]);
  const sparse = n < 4;
  // Long series: draw about 2 points per pixel column at most (LTTB keeps peaks and dips).
  const dense = n > plotW * 2;
  const keepIdx = (a: number, b: number, ys: number[]) => {
    const idx = Array.from({ length: b - a }, (_, k) => a + k);
    if (!dense) return idx;
    return lttb(idx.map((i) => ys[i]), Math.max(3, Math.round(((b - a) / n) * plotW * 1.5))).map((k) => idx[k]);
  };
  const thin = (a: number, b: number, src: Pt[], ys: number[]) => keepIdx(a, b, ys).map((i) => src[i]);
  const path = (p: Pt[]) => (sparse ? linePath(p) : dense ? linePath(p) : monotonePath(p));
  const actualPts = thin(0, lastActual + 1, pts, v);
  const fcPts = forecastFrom != null ? thin(lastActual, n, pts, v) : [];
  const cmpPts: Pt[] = cv.map((val, i) => [x(i), y(val)]);
  const cmpLine = cmpIdx.map((i) => cmpPts[i]);
  const cmpDraw = dense ? lttb(cmpIdx.map((i) => cv[i]), Math.round(plotW * 1.5)).map((k) => cmpLine[k]) : cmpLine;
  const bandIdx = hasBand ? keepIdx(0, n, v).filter((i) => data[i].low != null && data[i].high != null) : [];
  const bandPath = bandIdx.length > 1
    ? `${linePath(bandIdx.map((i) => [x(i), y(data[i].high as number)] as Pt))}L${bandIdx.slice().reverse().map((i) => `${x(i).toFixed(1)},${y(data[i].low as number).toFixed(1)}`).join("L")}Z`
    : "";
  const base = y(Math.max(yMin, 0));
  const area = actualPts.length > 1 ? `${path(actualPts)}L${x(lastActual)},${base}L${x(0)},${base}Z` : "";

  // Dense series: tick at period starts (month, or day for hourly data) instead of at evenly
  // spaced raw points, so labels land on round dates ("Feb", "Mar"), not "16, 3, 19".
  const maxT = maxTicksFor(plotW, size === "sm" ? 64 : 76);
  const starts = dense ? dates.map((d, i) => (i && d.getMonth() !== dates[i - 1].getMonth() ? i : -1)).filter((i) => i > 0) : [];
  const xTicks = dense && starts.length >= 2 ? pickIndices(starts.length, maxT).map((k) => starts[k]) : pickIndices(n, maxT);
  // Format only the ticks that draw. The year sub-label shows when the year changes between ticks.
  const tickLabels = dense && starts.length >= 2
    ? timeTicks(xTicks.map((i) => new Date(dates[i].getFullYear(), dates[i].getMonth(), 1)), "month")
    : timeTicks(xTicks.map((i) => dates[i]), grain);
  const labels = new Map(xTicks.map((i, k) => [i, tickLabels[k]]));

  // Direct labels at the right end of each line, nudged apart if they collide.
  const split = (a: number, b: number) => {
    if (!hasCmp || Math.abs(a - b) >= 16) return [a, b];
    const mid = (a + b) / 2, s = a <= b ? -1 : 1;
    return [mid + s * 8, mid - s * 8];
  };
  const [yA, yC] = split(pts[lastActual]?.[1] ?? 0, cmpPts[lastCmp]?.[1] ?? 0);
  // Notes and end labels are placed from final values, so nothing flips during the entry tween.
  const shown = annotations.filter((a) => a.index < n);
  const onCmp = (a: { on?: string }) => a.on === "compare";
  const [fA, fC] = n ? split(y(latest.value), hasCmp ? y(data[lastCmp].compare as number) : 0) : [0, 0];
  const place = placeNotes(
    shown.map((a) => ({ x: x(a.index), y: y(onCmp(a) ? data[a.index].compare as number : data[a.index].value), text: a.text })),
    n > 1 && !dense ? [
      { right: x(lastActual) - 6, y: fA, text: valueLabel, dy: [-8, 18] },
      ...(hasCmp ? [{ right: x(lastCmp) - 6, y: fC, text: compareLabel, dy: fC > fA ? [18, -8] : [-8, 18] }] : []),
    ] : [],
    plotW, padT, padT + plotH,
  );

  const bandAt = (i: number) => (data[i]?.low != null && data[i]?.high != null ? `${fmt(data[i].low as number, kind)} to ${fmt(data[i].high as number, kind)}` : "");
  const live = h != null && data[h] ? `${fmtDate(dates[h], grain)}: ${valueLabel} ${fmt(data[h].value, kind)}${hasCmp ? `, ${compareLabel} ${fmt(data[h].compare as number, kind)}` : ""}${bandAt(h) ? `, ${bandLabel.toLowerCase()} ${bandAt(h)}` : ""}${events.find((e) => e.index === h) ? `. ${events.find((e) => e.index === h)!.text}` : ""}` : "";

  return (
    <ChartCard title={title} subtitle={subtitle} source={source} table={table} empty={n === 0} skeleton="line" bodyHeight={height + 64} keys={annotations.length + events.length ? "N, P: notes. S plays sound." : "S plays sound."} {...state}>
      <div className="mb-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        {latest && (
          <Stat
            label={noActual ? `${valueLabel}, forecast` : forecastFrom != null ? `${valueLabel}, latest actual` : valueLabel}
            value={fmt(latest.value, kind, { compact: false })}
            extra={n > 1 && !vsSeries && hasBase && <DeltaPill delta={delta} polarity={polarity} label={hasCmp ? `vs ${compareLabel.toLowerCase()}` : "since start"} />}
          />
        )}
        {vsSeries && latest && <Stat label={noActual ? `${compareLabel}, forecast` : heroC >= 0 && heroC !== lastActual ? `${compareLabel}, ${fmtDate(dates[heroC], grain)}` : forecastFrom != null ? `${compareLabel}, latest actual` : compareLabel} value={fmt(heroCmp, kind, { compact: false })} />}
        {n > 1 && !vsSeries && hasBase && <span className="pb-1 text-[12px] text-wc-muted">{hasCmp ? `vs ${compareLabel.toLowerCase()}` : `since ${fmtDate(dates[0], grain)}`}</span>}
      </div>

      <div ref={wrap} {...nav.bind} role="group" aria-roledescription="chart" aria-label={summary} aria-describedby={hintId} style={{ ...nav.bind.style, height }}>
        <span id={hintId} className="sr-only">Use left and right arrow keys to read each value. Page up and page down jump further. Press S to hear the trend as rising and falling tones.{hasBand ? ` The shaded band shows the ${bandLabel.toLowerCase()}.` : ""}</span>
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={`fill-${gid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={c.accent} stopOpacity="0.2" />
              <stop offset="100%" stopColor={c.accent} stopOpacity="0" />
            </linearGradient>
          </defs>

          {forecastFrom != null && n > 1 && (
            <g>
              <rect x={x(lastActual)} y={padT} width={plotW - x(lastActual)} height={plotH} fill={c.surface2} />
              {/* Keep the label inside the plot: right-align it when the forecast band is narrow. */}
              {plotW - x(lastActual) >= 60
                ? <text x={x(lastActual) + 6} y={padT + 12} fontSize="12" fill={c.muted}>Forecast</text>
                : <text x={plotW - 4} y={padT + plotH - 8} fontSize="12" textAnchor="end" fill={c.muted}>Forecast</text>}
            </g>
          )}

          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? c.axis : c.grid} strokeWidth={1} />
              <text x={plotW + 8} y={y(t) + 4} fontSize="12" fill={c.muted} className="tabular-nums">{fmtAxis(t)}</text>
            </g>
          ))}

          {target && (
            <g>
              <line x1={0} x2={plotW} y1={y(target.value)} y2={y(target.value)} stroke={c.axis} strokeDasharray="5 4" />
              <text x={4} y={y(target.value) - 6} fontSize="12" fill={c.ink2} fontWeight={500}>{target.label} {fmt(target.value, kind)}</text>
            </g>
          )}

          {(() => {
            // Event labels sit above the plot. When two would touch, the later one drops into
            // the plot beside its rule, so labels never overlap at phone widths.
            let prevEnd = -Infinity;
            return events.filter((e) => e.index < n).sort((a, b) => a.index - b.index).map((e) => {
              const ex = x(e.index), w = e.text.length * 6.6;
              const anchor = ex < w / 2 + 4 ? "start" : ex > plotW - w / 2 - 4 ? "end" : "middle";
              const left = anchor === "start" ? ex : anchor === "end" ? ex - w : ex - w / 2;
              const inside = left < prevEnd + 8;
              if (!inside) prevEnd = left + w;
              return (
                <g key={`ev-${e.index}`}>
                  <line x1={ex} x2={ex} y1={padT - 2} y2={padT + plotH} stroke={c.axis} strokeDasharray="2 3" />
                  {inside
                    ? <text x={ex + 4} y={padT + 12} fontSize="12" fill={c.ink2} fontWeight={500} stroke={c.surface} strokeWidth={3} paintOrder="stroke">{e.text}</text>
                    : <text x={ex + (anchor === "start" ? 4 : anchor === "end" ? -4 : 0)} y={padT - 6} textAnchor={anchor} fontSize="12" fill={c.ink2} fontWeight={500}>{e.text}</text>}
                </g>
              );
            });
          })()}

          {bandPath && <path d={bandPath} fill={soft(c.accent, 18)} stroke="none" />}
          {bandPath && n > 1 && (() => {
            const i = bandIdx[Math.floor(bandIdx.length * 0.6)] ?? bandIdx[0];
            return <text x={x(i)} y={y(data[i].high as number) - 6} textAnchor="middle" fontSize="12" fill={c.accentInk}>{bandLabel}</text>;
          })()}

          {cmpDraw.length > 1 && <path d={path(cmpDraw)} fill="none" stroke={c.compare} strokeWidth="1.5" strokeDasharray="1 0" />}
          {cmpDraw.length === 1 && n > 1 && <circle cx={cmpDraw[0][0]} cy={cmpDraw[0][1]} r="3" fill={c.compare} />}
          {area && <path d={area} fill={`url(#fill-${gid})`} />}
          {actualPts.length > 1 && <path d={path(actualPts)} fill="none" stroke={c.accent} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />}
          {fcPts.length > 1 && <path d={path(fcPts)} fill="none" stroke={c.accent} strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />}

          {/* Markers: always for sparse data, so a 2-point line still reads as two readings. */}
          {(sparse || n === 1) && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={n === 1 ? 6 : 4} fill={c.accent} stroke={c.surface} strokeWidth="2" />)}
          {n === 1 && <text x={pts[0][0]} y={pts[0][1] - 14} textAnchor="middle" fontSize="13" fontWeight={600} fill={c.ink}>{fmt(data[0].value, kind)}</text>}

          {/* Direct labels */}
          {n > 1 && h == null && !dense && (
            <g fontSize="12" fontWeight={500} textAnchor="end">
              {place.ends[0] != null && <text x={x(lastActual) - 6} y={yA + place.ends[0]} fill={c.accentInk}>{valueLabel}</text>}
              {hasCmp && place.ends[1] != null && <text x={x(lastCmp) - 6} y={yC + place.ends[1]} fill={c.muted}>{compareLabel}</text>}
            </g>
          )}

          {shown.map((a, k) => {
            const [ax, ay] = (onCmp(a) ? cmpPts : pts)[a.index];
            const { up, anchor } = place.notes[k];
            return (
              <g key={`${a.index}-${a.on ?? "value"}`}>
                <line x1={ax} x2={ax} y1={up ? ay - 6 : ay + 6} y2={up ? ay - 22 : ay + 22} stroke={c.ink2} />
                <circle cx={ax} cy={ay} r="3.5" fill={c.surface} stroke={c.ink} strokeWidth="1.5" />
                <text x={ax} y={up ? ay - 27 : ay + 34} textAnchor={anchor} fontSize="12" fill={c.ink2}>{a.text}</text>
              </g>
            );
          })}

          {h != null && n > 1 && (
            <g>
              <line x1={x(h)} x2={x(h)} y1={padT} y2={padT + plotH} stroke={c.axis} />
              {isNum(data[h]?.compare) && <circle cx={x(h)} cy={cmpPts[h][1]} r="4.5" fill={c.compare} stroke={c.surface} strokeWidth="2" />}
              <circle cx={x(h)} cy={pts[h][1]} r="5" fill={c.accent} stroke={c.surface} strokeWidth="2" />
            </g>
          )}

          {xTicks.map((i) => {
            const anchor = n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle";
            return (
              <g key={i} fontSize="12" textAnchor={anchor} fill={i === h ? c.ink : c.muted} fontWeight={i === h ? 600 : 400}>
                <text x={x(i)} y={padT + plotH + 18}>{labels.get(i)?.label}</text>
                {labels.get(i)?.sub && <text x={x(i)} y={padT + plotH + 32} fill={c.muted} fontWeight={400}>{labels.get(i)?.sub}</text>}
              </g>
            );
          })}
        </svg>

        {h != null && data[h] && n > 1 && (
          <Tip x={x(h)} y={Math.min(pts[h][1], isNum(data[h].compare) ? cmpPts[h][1] : Infinity) - 88} bound={plotW}>
            <div className="mb-1 text-[12px] text-wc-tip-muted">{fmtDate(dates[h], grain)}{forecastFrom != null && (noActual || h > forecastFrom) ? " (forecast)" : ""}</div>
            <TipRow color={c.accent} label={valueLabel} value={fmt(data[h].value, kind, { compact: false })} />
            {bandAt(h) && <div className="text-[12px] text-wc-tip-muted">{bandLabel}: {fmt(data[h].low as number, kind)} to {fmt(data[h].high as number, kind)}</div>}
            {hasCmp && <TipRow color={c.compare} label={compareLabel} value={fmt(data[h].compare as number, kind, { compact: false })} />}
            {!vsSeries && isNum(data[h].compare) && (
              <div className="mt-1.5 border-t border-white/10 pt-1.5 text-[12px]">
                <DeltaPill delta={pctChange(data[h].value, data[h].compare as number)} polarity={polarity} label={`vs ${compareLabel.toLowerCase()}`} />
              </div>
            )}
          </Tip>
        )}
        <LiveRegion at={nav.pos} text={live} />
      </div>
      {dropped > 0 && <SparseNote>{dropped} of {raw.length} readings {dropped === 1 ? "has no value and is" : "have no value and are"} not plotted. View data shows {dropped === 1 ? "it" : "them"}.</SparseNote>}
      {cmpGaps > 0 && <SparseNote>{cmpGaps} of {n} {compareLabel} readings {cmpGaps === 1 ? "is" : "are"} missing. The line joins across {cmpGaps === 1 ? "it" : "them"}.</SparseNote>}
      {pins.length > annotations.length && <SparseNote>{pins.length - annotations.length} note{pins.length - annotations.length === 1 ? "" : "s"} left out: no {compareLabel} reading at that point.</SparseNote>}
      {n === 1 && <SparseNote>One reading so far. The trend line appears after the next update.</SparseNote>}
      {n > 1 && n < 4 && <SparseNote>Only {n} readings so far, so each one is marked.</SparseNote>}
    </ChartCard>
  );
}

type Box = { l: number; r: number; t: number; b: number };
const textBox = (x: number, base: number, text: string, anchor: "start" | "middle" | "end"): Box => {
  const w = text.length * 6.6, l = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  return { l, r: l + w, t: base - 12, b: base + 3 };
};
const hits = (p: Box, q: Box) => p.l < q.r + 4 && q.l < p.r + 4 && p.t < q.b + 2 && q.t < p.b + 2;

/** Notes keep clear of the end labels. A note tries its usual side, then the other side, then the
 *  other text anchor. If none clears, the end label moves to the far side of its line, and it drops
 *  only when that fails too (the hero and tooltip still name the line). dy is an offset from y. */
function placeNotes(
  notes: { x: number; y: number; text: string }[],
  ends: { right: number; y: number; text: string; dy: number[] }[],
  plotW: number, top: number, bottom: number,
) {
  const inside = (b: Box) => b.l >= 0 && b.r <= plotW && b.t >= 0 && b.b <= bottom;
  const endBox = (i: number, dy: number) => textBox(ends[i].right, ends[i].y + dy, ends[i].text, "end");
  const home = ends.map((e, i) => endBox(i, e.dy[0]));
  const taken: Box[] = [];
  const placed = notes.map((a) => {
    const w = a.text.length * 6.6;
    const auto = a.x < w / 2 + 2 ? "start" as const : a.x > plotW - w / 2 - 2 ? "end" as const : "middle" as const;
    const other = auto === "end" ? "start" as const : "end" as const;
    const first = a.y - top > 40;
    const tries = [first, !first].flatMap((up) => [auto, other].map((anchor) => ({ up, anchor, box: textBox(a.x, up ? a.y - 27 : a.y + 34, a.text, anchor) })));
    const fit = tries.filter((t) => inside(t.box) && !taken.some((b) => hits(t.box, b)));
    const pick = fit.find((t) => !home.some((b) => hits(t.box, b))) ?? fit[0] ?? tries[0];
    taken.push(pick.box);
    return { up: pick.up, anchor: pick.anchor };
  });
  const out: (number | null)[] = [];
  ends.forEach((e, i) => {
    const others = out.flatMap((dy, k) => (dy == null ? [] : [endBox(k, dy)]));
    const dy = e.dy.find((d, k) => { const b = endBox(i, d); return (k === 0 || inside(b)) && ![...taken, ...others].some((q) => hits(b, q)); });
    out.push(dy ?? null);
  });
  return { notes: placed, ends: out };
}
