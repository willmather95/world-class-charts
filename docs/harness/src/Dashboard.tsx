import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  BaselineBars, ChartPrefs, ClimbChart, DashboardPage, TrendAreaChart, dashboardHeadline,
  dashboardSupport, fmtCurrency, fmtDelta, pctChange, tone, type Status,
} from "./templates";

const channels = [
  { label: "Google Ads", base: 54600, actual: 71800 },
  { label: "Email", base: 13300, actual: 17900 },
  { label: "Organic search", base: 38200, actual: 41500 },
  { label: "Meta Ads", base: 34900, actual: 33100 },
  { label: "Direct", base: 22200, actual: 22100 },
];
const locations = [
  { label: "All locations", base: 180000, actual: 186400 },
  { label: "Downtown", base: 78000, actual: 84100 },
  { label: "Riverside", base: 60000, actual: 61700 },
  { label: "Northgate", base: 42000, actual: 40600 },
];
const revenue = [121000, 118400, 126900, 131500, 138200, 135700, 142800, 149600, 151100, 158300, 163200, 186400];
const start = { label: "October", value: revenue[10] };
const end = { label: "November", value: revenue[11] };
const goal = locations[0].base;
const money = (v: number) => fmtCurrency(v, { compact: false });
const contributors = channels.map(r => ({
  label: r.label, value: r.actual - r.base, note: `${money(r.base)} → ${money(r.actual)}`,
}));
const groups = [
  { label: "Locations", comparedWith: "goal", rows: locations },
  { label: "Channels", comparedWith: start.label, rows: channels },
];
const params = new URLSearchParams(location.search);
const tv = params.has("tv");
const mode = location.hash.slice(1);
const brand = <><svg viewBox="0 0 40 32" width="36" className="text-wc-accent-ink" aria-hidden>
  <path d="M1 23 15 2l5 8-3 4-2-3-8 12zm11 0L26 2l14 21H24l-3-5h10l-5-7-8 12zM1 26h39l-4 5H5z" fill="currentColor" />
</svg>Lakeside Climb</>;
const headline = dashboardHeadline({ lead: "November bookings brought in", actual: end.value, goal });
const support = dashboardSupport({ start: start.value, end: end.value, contributors, previousLabel: start.label });

function Revenue() {
  const [monthly, setMonthly] = useState(false);
  return <section aria-label="Revenue breakdown" className="border-t border-wc-hairline pt-4 [&_.wc-card]:rounded-none [&_.wc-card]:px-0! [&_.wc-card]:pt-0! [&_.wc-card]:shadow-none [&_.wc-card]:ring-0">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[20px] leading-7 font-semibold tracking-tight">Revenue by {monthly ? "month" : "channel"}</h2>
      <div role="group" aria-label="Break down revenue" className="flex gap-1 rounded-wc-tip bg-wc-track p-1">
        {["What changed", "Monthly trend"].map((label, i) => <button key={label} type="button" aria-pressed={monthly === !!i} onClick={() => setMonthly(!!i)}
          className="min-h-9 rounded-lg px-3 text-[13px] leading-5 font-medium text-wc-ink-2 hover:text-wc-accent-ink focus-visible:outline-2 focus-visible:outline-wc-focus active:bg-wc-surface-2 aria-pressed:bg-wc-surface aria-pressed:text-wc-ink forced-colors:aria-pressed:outline-2">{label}</button>)}
      </div>
    </div>
    <div className="grid grid-cols-1">
      <div inert={monthly} className={monthly ? "invisible col-start-1 row-start-1" : "col-start-1 row-start-1"}>
        <ClimbChart title="What each channel added or took away" start={start} end={end} goal={goal}
          contributors={contributors} source="Booking system" />
      </div>
      <div inert={!monthly} className={`col-start-1 row-start-1 [&_footer]:flex-wrap ${monthly ? "" : "invisible"}`}>
        <TrendAreaChart title="Dec 2025 to Nov 2026" kind="currency" valueLabel="Revenue" target={{ label: "November goal", value: goal }}
          data={revenue.map((value, i) => ({ date: new Date(2025, 11 + i, 1), value }))} source="Booking system" />
      </div>
    </div>
  </section>;
}

function Stats() {
  return <section>
    <h2 className={tv ? "sr-only" : "mb-4 text-[20px] leading-7 font-semibold tracking-tight"}>November vs. October</h2>
    <dl className="grid grid-cols-2 gap-4 @min-[720px]:grid-cols-3">
      {[
        { label: "Revenue", actual: end.value, prior: start.value, display: money, lower: false },
        { label: "Bookings", actual: 2330, prior: 2176, display: (n: number) => n.toLocaleString("en-US"), lower: false },
        { label: "Ad cost per booking", actual: 10, prior: 11, display: (n: number) => fmtCurrency(n, { decimals: 2, showCents: true }), lower: true },
      ].map(({ label, actual, prior, display, lower }) => {
        const delta = tone(actual - prior, lower ? "down-good" : "up-good");
        return <div key={label} className="first:col-span-2 @min-[720px]:first:col-span-1">
          <dt className="text-[13px] leading-5 text-wc-ink-2">{label}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-2"><span className="text-[28px] leading-8 font-semibold tracking-tight">{display(actual)}</span>
            <span className={delta === "positive" ? "font-medium text-wc-positive-ink" : delta === "negative" ? "font-medium text-wc-negative-ink" : "font-medium"}>
              {fmtDelta(pctChange(actual, prior), "percent", { decimals: 1 })}
            </span>
            <span className="w-full text-[12px] leading-4 text-wc-muted">October {display(prior)}{lower && " (lower is better)"}</span>
          </dd>
        </div>;
      })}
    </dl>
  </section>;
}

function Example() {
  const [choice, setChoice] = useState<boolean | null>(mode === "dark" ? true : mode === "light" || mode === "brand" ? false : null);
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const dark = choice ?? systemDark;
  const [status, setStatus] = useState<Status>(mode === "loading" || mode === "error" ? mode : "ready");
  return <div data-theme={dark ? "dark" : "light"} data-brand={mode === "brand" ? "example" : undefined}>
    <DashboardPage tv={tv} status={status} empty={mode === "empty"} emptyText="No bookings in this period." onRetry={() => setStatus("ready")}
      brand={brand} period={<><span className="font-medium text-wc-ink">November 2026</span> compared with October 2026{tv && ". Updated Dec 1, 9:00 AM. Sample data."}</>}
      controls={<button type="button" aria-pressed={dark} onClick={() => setChoice(!dark)} aria-label="Dark mode"
        className="grid size-9 place-items-center rounded-lg border border-wc-hairline hover:bg-wc-surface-2 focus-visible:outline-2 focus-visible:outline-wc-focus active:bg-wc-track">
        <svg viewBox="0 0 24 24" width="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" /></>
            : <path d="M21 14A9.2 9.2 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z" />}
        </svg>
      </button>}
      headline={params.has("long") ? dashboardHeadline({ lead: "November bookings across every Lakeside Climb location brought in", actual: end.value, goal, previous: start.value, previousLabel: "October" }) : headline} support={support}
      attention={params.has("clear") ? [] : ["Northgate finished $1,400 short of goal.", "Meta Ads revenue fell $1,800."]}
      hero={tv ? <ClimbChart title="What each channel added or took away" start={start} end={end} goal={goal}
        contributors={contributors} height={224} /> : <Revenue />} heroLabel="revenue breakdown"
      detail={<BaselineBars title="Revenue change" actualLabel="November" highlight={4} flagged={[3, 7]} groups={groups} source="Booking system" />}
      stats={<Stats />}
      footer={<div className="flex flex-wrap items-center justify-between gap-4">Source: booking system. Updated Dec 1, 9:00 AM. Sample data.<ChartPrefs /></div>} />
  </div>;
}

function Cases() {
  const props = { start: { label: "Previous", value: 100 }, end: { label: "Current", value: 100 } };
  const steps = (...values: (number | null)[]) => values.map((value, i) => ({ label: `Item ${i + 1}`, value }));
  const [error, setError] = useState(true);
  return <main className="min-h-dvh bg-wc-page p-4 font-wc text-wc-ink">
    <h1 className="mb-4 text-[24px] leading-8 font-semibold">Contribution and comparison checks</h1>
    <h2 className="sr-only">Chart examples</h2>
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
      <ClimbChart title="Costs fell" {...props} end={{ label: "Current", value: 70 }} goal={80} contributors={steps(-25, -5)} polarity="down-good" />
      <ClimbChart title="Mixed changes" {...props} contributors={steps(20, -20, 0)} />
      <ClimbChart title="No change" {...props} contributors={steps(0)} />
      <ClimbChart title="Below goal" {...props} end={{ label: "Current", value: 120 }} goal={150} contributors={steps(20)} />
      <ClimbChart title="Missing and unexplained" {...props} contributors={steps(8, null, -2)} />
      <ClimbChart title="Ten contributors" {...props} contributors={steps(10, -3, 1, -4, 3, 1, -2, -1, -1, -4)} />
      <ClimbChart title="Missing total" {...props} end={{ label: "Current", value: null }} contributors={steps(4)} />
      <BaselineBars title="New and missing" groups={[{ label: "Stores", comparedWith: "goal", rows: [
        { label: "New store", base: 0, actual: 12 }, { label: "Existing", base: 20, actual: 20 }, { label: "Missing", base: null, actual: 2 },
      ] }]} />
      <ClimbChart title="Small increase" {...props} end={{label:"Current", value:100.05}} contributors={steps(.05)} />
      <BaselineBars title="Bookings" kind="number" groups={[{label:"Bookings", comparedWith:"October", rows:[
        { label:"New store",base:0,actual:1 }, { label:"Small",base:10000,actual:10001 },
        { label:"Flat",base:0,actual:0 }, { label:"Loss",base:10000,actual:9999 },
        { label:"Missing",base:null,actual:10 }, { label:"Growth",base:100000,actual:125504 },
      ]}]} />
      <ClimbChart title="Loading climb" {...props} contributors={[]} status="loading" />
      <BaselineBars title="Loading bars" groups={[]} status="loading" />
      <ClimbChart title="Failed climb" {...props} contributors={steps(0)} status={error ? "error" : "ready"} onRetry={() => setError(false)} />
      <BaselineBars title="Failed bars" groups={groups} status={error ? "error" : "ready"} onRetry={() => setError(false)} />
      <ClimbChart title="Empty climb" {...props} contributors={[]} emptyText="No contributions yet." />
      <BaselineBars title="Empty bars" groups={[]} emptyText="No comparisons yet." />
    </div>
  </main>;
}
createRoot(document.getElementById("root")!).render(mode === "cases" ? <Cases /> : <Example />);
