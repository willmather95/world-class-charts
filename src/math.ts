// Plain number helpers with no React and no "use client", so server code can call them.
/** A real, finite number: false for null, undefined, NaN and Infinity. */
export const isNum = (v: unknown): v is number => Number.isFinite(v);

/** Nice tick values from lo to hi (1, 2, 2.5, 5 x 10^n steps). Bars must pass lo = 0. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!isFinite(lo) || !isFinite(hi)) return [0, 1];
  if (lo === hi) { hi = lo === 0 ? 1 : lo + Math.abs(lo) * 0.5; if (lo > 0) lo = 0; }
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) out.push(Math.round(v / step) * step);
  return out;
}
