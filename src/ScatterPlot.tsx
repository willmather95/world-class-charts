"use client";
// Scatter: how two measures relate across items, up to 500 points. Each group has its own shape as
// well as its own color, always, so groups stay apart in grayscale, print and with Patterns on.
// Marks are one path per group, so 500 points stay cheap. Soft fill plus a full-color edge (ghost).
// highlight: labels name those points; the rest go gray. Labels try eight spots and take the one
// that clears other labels and marks. size: marker area, never radius. Axes follow the data and are
// not forced to zero. Optional: trend (least-squares line), quadrants (two reference lines).
// One tab stop: arrows walk the points in x order, H and L jump to the highest and lowest y,
// N and P step through the labeled points, S plays y in x order.
// States: loading, error, empty, single point, sparse (no trend line under 4 points), bad rows
// (no x or y: not plotted, a note counts them, the table keeps them).
import { useId, useMemo } from "react";
import { ChartCard, SparseNote, Tip, TipRow, type StateProps } from "./ChartCard";
import { axisFormatter, fmt, type NumKind } from "./format";
import { LiveRegion, usePlotNav } from "./interaction";
import { c, cat, clamp, ghost, isNum, niceTicks, scaleLinear, sizeOf, useEntrance, useWidth } from "./lib";

export type ScatterPoint = { label: string; x: number | null; y: number | null; size?: number | null; group?: string };
const MAX_POINTS = 500;
const R_MAX = 14, R_MIN = 2.5, MAX_KEYS = 8;
/** Radius with area proportional to size. R_MIN is a floor: smaller or missing sizes stay visible. */
export const markerRadius = (size: number | null | undefined, max: number) => (isNum(size) && size > 0 && max > 0 ? Math.max(R_MIN, R_MAX * Math.sqrt(size / max)) : R_MIN);

export function ScatterPlot({
  title, subtitle, data, xLabel, yLabel, xKind = "number", yKind = "number", sizeLabel = "Size", highlight, trend = false, quadrants, height = 340, source, ...state
}: StateProps & {
  title: string;
  subtitle?: string;
  data: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xKind?: NumKind;
  yKind?: NumKind;
  sizeLabel?: string;
  /** Labels of points to name on the chart. Keep to about 8. */
  highlight?: string[];
  /** Draw a least-squares line. Needs 4 points or more. */
  trend?: boolean;
  /** Reference lines that cut the plot into four, e.g. the medians or a target. */
  quadrants?: { x: number; y: number };
  height?: number;
  source?: string;
}) {
  const hasSize = data.some((d) => isNum(d.size));
  const hasGroup = data.some((d) => d.group);
  const table = data.length ? {
    caption: `${title}, ${yLabel} by ${xLabel}`,
    columns: ["Item", xLabel, yLabel, ...(hasSize ? [sizeLabel] : []), ...(hasGroup ? ["Group"] : [])],
    rows: data.map((d) => [d.label, fmt(d.x, xKind, { compact: false }), fmt(d.y, yKind, { compact: false }), ...(hasSize ? [fmt(d.size, "number", { compact: false })] : []), ...(hasGroup ? [d.group ?? ""] : [])]),
  } : undefined;
  return (
    <ChartCard title={title} subtitle={subtitle} source={source} table={table} empty={!data.some((d) => isNum(d.x) && isNum(d.y))} skeleton="grid" bodyHeight={height + 24} keys="N, P: labeled points. S plays sound." {...state} emptyText={state.emptyText ?? (data.length ? `${data.length} ${data.length === 1 ? "row has" : "rows have"} no usable x and y.` : undefined)}>
      <Plot title={title} data={data} xLabel={xLabel} yLabel={yLabel} xKind={xKind} yKind={yKind} sizeLabel={sizeLabel} hasSize={hasSize} highlight={highlight} trend={trend} quadrants={quadrants} height={height} />
    </ChartCard>
  );
}

/* ---------- Marker shapes: unit polygons, one per group ---------- */
const star = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.5 : 1.25; return [r * Math.cos(a), r * Math.sin(a)]; });
const POLY: number[][][] = [
  [],
  [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]],
  [[0, -1.3], [1.3, 0], [0, 1.3], [-1.3, 0]],
  [[0, -1.25], [1.15, 0.85], [-1.15, 0.85]],
  [[0, 1.25], [-1.15, -0.85], [1.15, -0.85]],
  [[-0.4, -1.2], [0.4, -1.2], [0.4, -0.4], [1.2, -0.4], [1.2, 0.4], [0.4, 0.4], [0.4, 1.2], [-0.4, 1.2], [-0.4, 0.4], [-1.2, 0.4], [-1.2, -0.4], [-0.4, -0.4]],
  star,
  [[-0.45, -1.1], [0.45, -1.1], [0.45, 1.1], [-0.45, 1.1]],
];
const shape = (k: number, x: number, y: number, r: number) => {
  const pts = POLY[k % POLY.length];
  if (!pts.length) return `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(2 * r).toFixed(1)},0a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(-2 * r).toFixed(1)},0Z`;
  return `M${pts.map(([a, b]) => `${(x + a * r).toFixed(1)},${(y + b * r).toFixed(1)}`).join("L")}Z`;
};
const Mark = ({ k, color }: { k: number; color: string }) => (
  <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden className="shrink-0"><path d={shape(k, 0, 0, 4)} {...ghost(color, 45)} /></svg>
);

/** Nice ticks over the data, plus a reference value if any. Never forced to zero. */
function axis(vals: number[], count: number, at?: number) {
  const all = at != null ? [...vals, at] : vals;
  if (!all.length) return [0, 1];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { const pad = Math.abs(lo) * 0.1 || 1; lo -= pad; hi += pad; }
  return niceTicks(lo, hi, count);
}

type Box = { l: number; r: number; t: number; b: number };
const hit = (p: Box, q: Box) => p.l < q.r && q.l < p.r && p.t < q.b && q.t < p.b;

// Its own component so it mounts with the data: useWidth then measures the real plot after a load.
function Plot({ title, data, xLabel, yLabel, xKind, yKind, sizeLabel, hasSize, highlight, trend, quadrants, height }: {
  title: string; data: ScatterPoint[]; xLabel: string; yLabel: string; xKind: NumKind; yKind: NumKind; sizeLabel: string; hasSize: boolean;
  highlight?: string[]; trend: boolean; quadrants?: { x: number; y: number }; height: number;
}) {
  const hintId = `${useId().replace(/:/g, "")}-hint`;
  const [wrap, width] = useWidth<HTMLDivElement>(560);
  const size = sizeOf(width);
  const reveal = useEntrance();
  const ok = data.filter((d) => isNum(d.x) && isNum(d.y)) as (ScatterPoint & { x: number; y: number })[];
  const dropped = data.length - ok.length;
  const pts = useMemo(() => ok.slice(0, MAX_POINTS).sort((a, b) => a.x - b.x || a.y - b.y), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const cut = ok.length - pts.length;
  const m = pts.length;
  const groups = [...new Set(ok.slice(0, MAX_POINTS).map((p) => p.group ?? ""))]; // data order, so sorting never swaps shapes
  const named = groups.some(Boolean);
  // Eight shapes and colors. Past that the tail shares the last slot under "Other (n)".
  const keyNames = (groups.length > MAX_KEYS ? [...groups.slice(0, MAX_KEYS - 1), `Other (${groups.length - MAX_KEYS + 1})`] : groups).map((g) => g || "Ungrouped");

  const axisW = size === "sm" ? 40 : 52, padT = 24, padB = 44, padR = 14;
  const plotW = Math.max(40, width - axisW - padR), plotH = height - padT - padB;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const xTicks = axis(xs, clamp(Math.floor(plotW / 84), 2, 6), quadrants?.x);
  const yTicks = axis(ys, plotH < 200 ? 3 : 4, quadrants?.y);
  const fmtX = axisFormatter(xTicks, xKind), fmtY = axisFormatter(yTicks, yKind);
  const px = scaleLinear(xTicks[0], xTicks[xTicks.length - 1], axisW, axisW + plotW);
  const py = scaleLinear(yTicks[0], yTicks[yTicks.length - 1], padT + plotH, padT);
  const maxS = Math.max(0, ...pts.map((p) => (isNum(p.size) && p.size > 0 ? p.size : 0)));
  const rOf = (p: ScatterPoint) => (m === 1 ? 7 : !hasSize ? 4.5 : markerRadius(p.size, maxS));
  const floorSize = maxS * (R_MIN / R_MAX) ** 2;
  const floored = hasSize && pts.some((p) => !isNum(p.size) || p.size <= floorSize);
  const gi = (p: ScatterPoint) => Math.min(groups.indexOf(p.group ?? ""), keyNames.length - 1);
  // Only names that exist: a stale highlight must not gray every mark.
  const litKey = pts.filter((p) => highlight?.includes(p.label)).map((p) => p.label).join("\n");
  const lit = useMemo(() => new Set(litKey ? litKey.split("\n") : []), [litKey]);
  const scale = `${xTicks.join()}|${yTicks.join()}`; // quadrants can rescale the axes

  const fit = useMemo(() => {
    if (!trend || m < 4) return null;
    const mx = xs.reduce((a, b) => a + b, 0) / m, my = ys.reduce((a, b) => a + b, 0) / m;
    const ss = xs.reduce((a, b) => a + (b - mx) ** 2, 0);
    if (!ss) return null;
    const slope = xs.reduce((a, b, i) => a + (b - mx) * (ys[i] - my), 0) / ss;
    return { slope, at: (v: number) => my + slope * (v - mx) };
  }, [pts, trend]); // eslint-disable-line react-hooks/exhaustive-deps
  const trendEnd = fit ? { x: px(xs[m - 1]), y: py(fit.at(xs[m - 1])) } : null;

  // Greedy label placement: try eight spots round each mark, then the same eight further out on a
  // leader. Labels never cross a label, the trend tag or a highlighted mark. Among the spots left,
  // take the one over the fewest gray marks (the halo keeps it legible). No spot: the label drops,
  // a note says so, and the tooltip and table still have it.
  const labels = useMemo(() => {
    const placed: { i: number; x: number; y: number; anchor: "start" | "middle" | "end"; far: boolean; box: Box }[] = [];
    const boxOf = (p: ScatterPoint & { x: number; y: number }): Box => { const r = rOf(p) + 1; return { l: px(p.x) - r, r: px(p.x) + r, t: py(p.y) - r, b: py(p.y) + r }; };
    const quiet = pts.filter((p) => !lit.has(p.label)).map(boxOf);
    const hard = pts.filter((p) => lit.has(p.label)).map(boxOf);
    if (trendEnd) hard.push({ l: trendEnd.x - 40, r: trendEnd.x, t: trendEnd.y - 20, b: trendEnd.y - 4 });
    const spots = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]] as const;
    pts.forEach((p, i) => {
      if (!lit.has(p.label)) return;
      const w = p.label.length * 6.8, r0 = rOf(p) + 4, cx = px(p.x), cy = py(p.y);
      let best: (typeof placed)[number] | null = null, score = Infinity;
      for (const far of [false, true]) {
        const r = far ? r0 + 18 : r0;
        for (const [dx, dy] of spots) {
          const anchor = dx > 0 ? "start" as const : dx < 0 ? "end" as const : "middle" as const;
          const tx = cx + dx * r, base = cy + 4 + dy * (r + 6);
          const box = { l: anchor === "start" ? tx : anchor === "end" ? tx - w : tx - w / 2, r: anchor === "start" ? tx + w : anchor === "end" ? tx : tx + w / 2, t: base - 11, b: base + 3 };
          if (box.l < axisW || box.r > axisW + plotW + padR || box.t < 0 || box.b > padT + plotH) continue;
          if (placed.some((q) => hit(box, q.box)) || hard.some((q) => hit(box, q))) continue;
          const cost = quiet.filter((q) => hit(box, q)).length + (far ? 2 : 0);
          if (cost < score) { score = cost; best = { i, x: tx, y: base, anchor, far, box }; }
        }
      }
      if (best) placed.push(best);
    });
    return placed;
  }, [pts, width, height, lit, trend, scale]); // eslint-disable-line react-hooks/exhaustive-deps
  const missed = pts.filter((p) => lit.has(p.label)).length - labels.length;

  // Marks as one path per group: hover redraws only the active overlay.
  const paths = useMemo(() => {
    const quiet = keyNames.map(() => ""), bold = keyNames.map(() => "");
    pts.forEach((p) => { const g = gi(p), d = shape(g, px(p.x), py(p.y), rOf(p) * reveal); if (lit.has(p.label)) bold[g] += d; else quiet[g] += d; });
    return { quiet, bold };
  }, [pts, width, height, reveal, lit, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  const nearest = (mx: number, my: number) => {
    let best = -1, d = Infinity;
    pts.forEach((p, i) => { const e = Math.hypot(px(p.x) - mx, py(p.y) - my); if (e < d) { d = e; best = i; } });
    return best < 0 || d > 44 ? null : best;
  };
  const marks = pts.flatMap((p, i) => (lit.has(p.label) ? [i] : []));
  const nav = usePlotNav(m, nearest, 1, () => ys, { values: () => ys, marks: () => marks });
  const h = nav.active != null && pts[nav.active] ? nav.active : null;
  const a = h != null ? pts[h] : null;

  const tint = (g: number) => cat(g);
  const say = (p: ScatterPoint) => `${p.label}: ${xLabel} ${fmt(p.x, xKind)}, ${yLabel} ${fmt(p.y, yKind)}${isNum(p.size) ? `, ${sizeLabel} ${fmt(p.size)}` : ""}${p.group ? `, ${p.group}` : ""}`;
  const summary = `${title}. ${m} point${m === 1 ? "" : "s"}. ${xLabel} from ${fmt(Math.min(...xs), xKind)} to ${fmt(Math.max(...xs), xKind)}. ${yLabel} from ${fmt(Math.min(...ys), yKind)} to ${fmt(Math.max(...ys), yKind)}.${fit ? ` The trend line ${fit.slope > 0 ? "rises" : fit.slope < 0 ? "falls" : "is flat"}.` : ""}${named ? ` ${groups.length} groups.` : ""}`;

  return (
    <>
      {named && (
        <ul aria-label="Group key" className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-wc-muted">
          {keyNames.map((g, k) => <li key={g} className="flex items-center gap-1.5"><Mark k={k} color={tint(k)} />{g}</li>)}
        </ul>
      )}
      <div ref={wrap} {...nav.bind} role="group" aria-roledescription="scatter plot" aria-label={summary} aria-describedby={hintId} style={{ ...nav.bind.style, height }}>
        <span id={hintId} className="sr-only">Arrow keys walk the points from lowest to highest {xLabel}. H and L jump to the highest and lowest {yLabel}. N and P step through the labeled points. Press S to hear it.</span>
        <svg width={width} height={height} className="block overflow-visible" aria-hidden>
          <text x={0} y={12} fontSize="12" fontWeight={500} fill={c.ink2}>{yLabel}</text>
          <text x={axisW + plotW} y={height - 4} textAnchor="end" fontSize="12" fontWeight={500} fill={c.ink2}>{xLabel}</text>
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={axisW} x2={axisW + plotW} y1={py(t)} y2={py(t)} stroke={t === 0 ? c.axis : c.grid} />
              <text x={axisW - 8} y={py(t) + 4} textAnchor="end" fontSize="12" fill={c.muted} className="tabular-nums">{fmtY(t)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <g key={t}>
              <line x1={px(t)} x2={px(t)} y1={padT} y2={padT + plotH} stroke={t === 0 ? c.axis : c.grid} />
              <text x={px(t)} y={padT + plotH + 18} textAnchor={px(t) > width - 24 ? "end" : "middle"} fontSize="12" fill={c.muted} className="tabular-nums">{fmtX(t)}</text>
            </g>
          ))}
          {quadrants && (
            <g stroke={c.axis} strokeDasharray="5 4">
              <line x1={px(quadrants.x)} x2={px(quadrants.x)} y1={padT} y2={padT + plotH} />
              <line x1={axisW} x2={axisW + plotW} y1={py(quadrants.y)} y2={py(quadrants.y)} />
            </g>
          )}

          {paths.quiet.map((d, g) => d && <path key={g} data-wc-shape={g} d={d} {...ghost(lit.size ? c.compare : tint(g), lit.size ? 30 : 45)} />)}
          {fit && trendEnd && (
            <g>
              <line data-wc-trend="" x1={px(xs[0])} x2={trendEnd.x} y1={py(fit.at(xs[0]))} y2={trendEnd.y} stroke={c.ink2} strokeWidth="1.5" strokeDasharray="6 4" />
              <text x={trendEnd.x} y={trendEnd.y - 8} textAnchor="end" fontSize="12" fontWeight={500} fill={c.ink2} stroke={c.surface} strokeWidth={3} paintOrder="stroke">Trend</text>
            </g>
          )}
          {paths.bold.map((d, g) => d && <path key={g} data-wc-shape={g} data-wc-lit="" d={d} fill={tint(g)} stroke={c.surface} strokeWidth="1" />)}

          {labels.filter((l) => l.far).map((l) => <line key={l.i} x1={px(pts[l.i].x)} y1={py(pts[l.i].y)} x2={l.anchor === "start" ? l.box.l - 2 : l.anchor === "end" ? l.box.r + 2 : l.x} y2={l.anchor === "middle" ? (l.box.b < py(pts[l.i].y) ? l.box.b : l.box.t) : l.y - 4} stroke={c.ink2} />)}
          {labels.map((l) => (
            <text key={l.i} data-wc-point-label="" x={l.x} y={l.y} textAnchor={l.anchor} fontSize="12" fontWeight={500} fill={c.ink} stroke={c.surface} strokeWidth={3} paintOrder="stroke">{pts[l.i].label}</text>
          ))}

          {a && (
            <g>
              <line x1={px(a.x)} x2={px(a.x)} y1={py(a.y)} y2={padT + plotH} stroke={c.axis} strokeDasharray="2 3" />
              <line x1={axisW} x2={px(a.x)} y1={py(a.y)} y2={py(a.y)} stroke={c.axis} strokeDasharray="2 3" />
              <path data-wc-active="" d={shape(gi(a), px(a.x), py(a.y), rOf(a) + 2)} fill={tint(gi(a))} stroke={c.ink} strokeWidth="1.5" />
            </g>
          )}
        </svg>

        {a && (
          <Tip x={px(a.x)} y={py(a.y) - 96} bound={width}>
            <div className="mb-1 text-[13px] font-medium">{a.label}</div>
            <TipRow color={tint(gi(a))} label={xLabel} value={fmt(a.x, xKind, { compact: false })} />
            <TipRow color={tint(gi(a))} label={yLabel} value={fmt(a.y, yKind, { compact: false })} />
            {isNum(a.size) && <TipRow color={tint(gi(a))} label={sizeLabel} value={fmt(a.size, "number", { compact: false })} />}
            {a.group && <div className="text-[12px] text-wc-tip-muted">{a.group}</div>}
          </Tip>
        )}
        <LiveRegion at={nav.pos} text={a ? say(a) : ""} />
      </div>
      {hasSize && <SparseNote>Marker area shows {sizeLabel.toLowerCase()}.{floored ? ` Markers have a minimum size, so ${fmt(floorSize)} or less, or no value, look the same.` : ""}</SparseNote>}
      {dropped > 0 && <SparseNote>{dropped} of {data.length} rows {dropped === 1 ? "has" : "have"} no x or y and {dropped === 1 ? "is" : "are"} not plotted. View data shows {dropped === 1 ? "it" : "them"}.</SparseNote>}
      {cut > 0 && <SparseNote>Showing the first {MAX_POINTS} points of {ok.length}. The CSV has them all.</SparseNote>}
      {missed > 0 && <SparseNote>{missed} highlighted label{missed === 1 ? "" : "s"} did not fit. Hover or use the keys to read {missed === 1 ? "it" : "them"}.</SparseNote>}
      {m === 1 && <SparseNote>One point so far. A pattern needs more.</SparseNote>}
      {trend && m > 1 && !fit && <SparseNote>Too few points for a trend line.</SparseNote>}
    </>
  );
}
