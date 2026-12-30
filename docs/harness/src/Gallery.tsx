import { createRoot } from "react-dom/client";
import { useState, type ReactNode } from "react";
import {
  TrendAreaChart, PairedBars, StackedBars, DeltaBars, GoalProgress, BudgetCard, CategoryBreakdown,
  RadialBars, CalendarHeatmap, SparkTable, KpiSparkCard, StatStrip, SankeyFlow, RangeBars,
  SmallMultiples, BulletChart, Waterfall, SlopeChart, LineChart, ScatterPlot, ChartPrefs, ShareState,
} from "./templates";

// Deterministic sample data so screenshots are stable.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const trend = months.map((_, i) => ({ date: new Date(2026, i, 1), value: Math.round(4200 + i * 520 + Math.sin(i) * 600), compare: Math.round(3600 + i * 380 + Math.cos(i) * 400) }));
const paired = months.slice(0, 8).map((m, i) => ({ label: m, a: Math.round(2400 + rnd() * 1600), b: Math.round(1600 + rnd() * 1800 + (i === 5 ? 900 : 0)) }));
const stacked = months.slice(3, 10).map((m) => ({ label: m, values: [Math.round(300 + rnd() * 200), Math.round(160 + rnd() * 140), Math.round(80 + rnd() * 90), Math.round(30 + rnd() * 50)] }));
const series = [{ key: "search", label: "Search" }, { key: "direct", label: "Direct" }, { key: "social", label: "Social" }, { key: "email", label: "Email" }];
const days = Array.from({ length: 26 * 7 }, (_, i) => {
  const d = new Date(2026, 4, 4 + i);
  const wk = d.getDay() === 0 || d.getDay() === 6;
  return { date: d, value: i % 41 === 17 ? null : Math.max(0, Math.round((wk ? 2 : 9) * rnd() * (1 + i / 120))) };
});
const flowNodes = [
  { id: "income", label: "Income" }, { id: "home", label: "Home" }, { id: "living", label: "Living" }, { id: "save", label: "Savings" },
  { id: "rent", label: "Rent" }, { id: "util", label: "Utilities" }, { id: "food", label: "Groceries" }, { id: "fun", label: "Going out" },
  { id: "hsa", label: "HSA" }, { id: "invest", label: "Brokerage" },
].map((n, i) => ({ ...n, color: i === 0 ? "var(--wc-ink-2)" : undefined }));
const flowLinks = [
  { source: "income", target: "home", value: 2350 }, { source: "income", target: "living", value: 1400 }, { source: "income", target: "save", value: 1250 },
  { source: "home", target: "rent", value: 2100 }, { source: "home", target: "util", value: 250 },
  { source: "living", target: "food", value: 820 }, { source: "living", target: "fun", value: 580 },
  { source: "save", target: "hsa", value: 700 }, { source: "save", target: "invest", value: 550 },
];
// Forecast with an uncertainty band that widens with distance.
const fc = Array.from({ length: 18 }, (_, i) => {
  const v = Math.round(5200 + i * 310 + Math.sin(i * 0.9) * 380);
  const w = i < 11 ? 0 : (i - 10) * 260;
  return { date: new Date(2026, i, 1), value: v, low: i < 11 ? null : v - w, high: i < 11 ? null : v + w };
});
// 10,000 hourly readings: LTTB keeps the peaks while drawing about 1.5 points per pixel.
const dense = Array.from({ length: 10000 }, (_, i) => ({ date: new Date(2026, 0, 1, i), value: Math.round(220 + 60 * Math.sin(i / 240) + 25 * Math.sin(i / 17) + (i % 1777 === 300 ? 260 : 0) + (rnd() - 0.5) * 30) }));
const smDates = months.map((_, i) => new Date(2026, i, 1));
const walk = (b: number, d: number) => months.map((_, i) => Math.round(b + d * i + (rnd() - 0.5) * b * 0.16));
const multiples = [
  { label: "Chicago", values: walk(410, 22) }, { label: "Austin", values: walk(300, 34) }, { label: "Denver", values: walk(360, -8) },
  { label: "Atlanta", values: walk(280, 12) }, { label: "Seattle", values: walk(390, 4) }, { label: "Boston", values: walk(250, 18).map((v, i) => (i === 4 ? null : v)) },
  { label: "Miami", values: walk(200, 26) }, { label: "Phoenix", values: walk(330, -14) },
];
const spark = (base: number, drift: number) => Array.from({ length: 12 }, (_, i) => Math.round(base + drift * i + (rnd() - 0.5) * base * 0.2));

// Own generator, so the sample data above keeps its values.
let seed2 = 11;
const rnd2 = () => ((seed2 = (seed2 * 48271) % 2147483647) / 2147483647);
const plans = [
  { key: "starter", label: "Starter", values: [820, 840, 860, 900, 880, 870, 850, 860, 840, 830, 820, 810] },
  { key: "team", label: "Team", values: [420, 480, 560, 640, 720, 850, 930, 1010, 1090, 1180, 1260, 1340] },
  { key: "business", label: "Business", values: [300, 320, 330, null, null, 390, 420, 430, 460, 470, 500, 520] },
  { key: "free", label: "Free trial", values: [640, 620, 610, 600, 580, 590, 560, 570, 540, 530, 510, 500] },
];
const close = ["North", "South", "East", "West", "Central", "Coast"].map((label, p) => ({ key: label, label, values: months.map((_, i) => 0.031 + p * 0.0006 + Math.sin(i / 2 + p) * 0.004) }));
const brands = ["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark", "Wayne", "Tyrell", "Cyberdyne", "Wonka", "Vandelay", "Soylent"];
const spendData = Array.from({ length: 48 }, (_, i) => {
  const x = Math.round(900 + rnd2() * 8200), group = ["Search", "Social", "Email"][i % 3];
  return { label: i < brands.length ? brands[i] : `Account ${i + 1}`, x, y: Math.round(x * (2 + (i % 3) * 0.7) + (rnd2() - 0.5) * 7000 + 3000), size: Math.round(5 + rnd2() * 95), group };
});
const cloud = Array.from({ length: 500 }, (_, i) => { const a = rnd2() * 100, g = i % 4; return { label: `Item ${i + 1}`, x: Math.round(a * 10) / 10, y: Math.round((40 + a * (0.4 + g * 0.25) + (rnd2() - 0.5) * 34) * 10) / 10, group: ["A", "B", "C", "D"][g] }; });
const energy = [2019, 2020, 2021, 2022, 2023, 2024, 2025].map((yr, i) => ({ date: new Date(yr, 0, 1), value: [2800, 3200, 3700, 4400, 5100, 6000, 6900][i], compare: [9700, 9400, 9900, 10200, 10400, 10600, 10450][i] }));

// Moving the quadrant line far outside the data rescales the axes, so every mark must move.
function MovingQuadrant() {
  const [far, setFar] = useState(false);
  return (
    <div>
      <button type="button" className="mb-2 min-h-6 text-[13px] underline" onClick={() => setFar(true)}>Move the line</button>
      <ScatterPlot title="Scatter rescale" data={[{ label: "One", x: 40, y: 12 }, { label: "Two", x: 60, y: 22 }]} xLabel="X" yLabel="Y" quadrants={{ x: far ? 400 : 50, y: 15 }} />
    </div>
  );
}

function Set({ dark, title, brand }: { dark?: boolean; title: string; brand?: string }) {
  return (
    <section data-brand={brand} className={`${dark ? "dark" : ""} bg-wc-page px-6 py-10 font-wc text-wc-ink @container`}>
      <h2 className="mx-auto mb-6 max-w-[1360px] text-[13px] font-medium uppercase tracking-[0.08em] text-wc-muted">{title}</h2>
      <div className="mx-auto grid max-w-[1360px] grid-cols-1 items-start gap-5 md:grid-flow-dense md:grid-cols-2 xl:grid-cols-3">
        <Wide><StatStrip title="This month" items={[
          { label: "Revenue", value: 48210, kind: "currency", delta: 0.124, note: "vs September" },
          { label: "Active users", value: 12840, delta: 0.031, note: "vs September" },
          { label: "Refunds", value: 1320, kind: "currency", delta: -0.18, polarity: "down-good", note: "Lower is better" },
          { label: "Churn", value: 0.021, kind: "percent", delta: 0.004, polarity: "down-good", note: "Monthly" },
          { label: "NPS", value: null, note: "Survey opens Nov 3" },
        ]} source="Sample data" /></Wide>
        <Span2><TrendAreaChart title="Monthly revenue" subtitle="October is up 37% on last year and past the goal" data={trend} kind="currency" valueLabel="2026" compareLabel="2025"
          target={{ value: 9000, label: "Goal" }} annotations={[{ index: 5, text: "Price change" }]} forecastFrom={9} source="Billing system, sample" /></Span2>
        <Span2><TrendAreaChart title="Bookings forecast" subtitle="The range widens the further out we look" data={fc} valueLabel="Bookings" bandLabel="80% forecast range"
          events={[{ index: 3, text: "App launch" }, { index: 7, text: "Outage" }]} forecastFrom={11} source="Sample data" /></Span2>
        <Wide><SmallMultiples title="Weekly orders by city" subtitle="Austin and Miami grew fastest. Denver and Phoenix fell" dates={smDates} series={multiples} source="Sample data" /></Wide>
        <Span2><BulletChart title="Quarterly targets" subtitle="Two of four are on target" data={[
          { label: "Revenue", sublabel: "$ thousands", value: 268, target: 250, bands: [150, 225, 300] },
          { label: "New customers", value: 1700, target: 2000, bands: [1400, 2100, 2500] },
          { label: "Expansion", sublabel: "$ thousands", value: 82, target: 75, bands: [40, 70, 100] },
          { label: "Satisfaction", sublabel: "Out of 5", value: 3.6, target: 4.2, bands: [3, 4, 5] },
        ]} source="Sample data" /></Span2>
        <SlopeChart title="Market share" subtitle="Acme gained the most" fromLabel="2025" toLabel="2026" kind="percent" highlight={["Acme", "Globex"]} data={[
          { label: "Acme", from: 0.18, to: 0.27 }, { label: "Globex", from: 0.31, to: 0.24 }, { label: "Initech", from: 0.22, to: 0.21 },
          { label: "Umbrella", from: 0.14, to: 0.16 }, { label: "Hooli", from: 0.1, to: 0.08 },
        ]} source="Sample data" />
        <Span2><Waterfall title="Profit bridge" subtitle="Volume and price gains covered higher costs" kind="currency" start={{ label: "2025", value: 420000 }} endLabel="2026" steps={[
          { label: "Volume", value: 64000 }, { label: "Price", value: 91000 }, { label: "Costs", value: -118000 }, { label: "FX", value: -22000 }, { label: "Other", value: 9000 },
        ]} source="Sample data" /></Span2>
        <Span2><Waterfall title="Cost bridge" subtitle="Lower cost is the goal. Savings are the good news" kind="currency" polarity="down-good" start={{ label: "2025", value: 800000 }} endLabel="2026" steps={[
          { label: "Energy", value: -61000 }, { label: "Freight", value: 34000 }, { label: "Staff", value: -18000 }, { label: "Rent", value: 12000 },
        ]} source="Sample data" /></Span2>
        <Span2><Waterfall title="Mixed bridge" subtitle="A fall in costs helped profit" kind="currency" start={{ label: "2025", value: 420000 }} endLabel="2026" steps={[
          { label: "Sales", value: -40000 }, { label: "Cost cuts", value: -30000, good: true }, { label: "Fees", value: 12000, good: false },
        ]} source="Sample data" /></Span2>
        <Span2><TrendAreaChart title="Solar vs coal" subtitle="Coal peaked in 2024, then dipped" data={energy} grain="year" valueLabel="Solar and wind" compareLabel="Coal" compareIs="series" annotations={[{ index: 5, text: "2024 high", on: "compare" }]} source="Sample data" /></Span2>
        <Span2><TrendAreaChart title="Bad data: compare" subtitle="Two compare readings are missing" grain="year" valueLabel="Solar and wind" compareLabel="Coal" compareIs="series"
          annotations={[{ index: 2, text: "Missing coal note", on: "compare" }, { index: 3, text: "Coal note", on: "compare" }]}
          data={energy.slice(0, 6).map((d, i) => ({ ...d, compare: i === 2 || i === 5 ? null : d.compare }))} /></Span2>
        <TrendAreaChart title="Bad data: all forecast series" subtitle="The compare label does not say actual" forecastFrom={1} compareLabel="Coal" compareIs="series"
          data={[null, null, 30, 40].map((value, i) => ({ date: new Date(2026, i, 1), value, compare: 20 + i }))} />
        <TrendAreaChart title="Zoomed percent axis" subtitle="Ticks stay distinct" kind="percent" valueLabel="Rate" data={[0.1, 0.12, 0.2, 0.17].map((value, i) => ({ date: new Date(2026, i, 1), value }))} />
        <TrendAreaChart title="Note at line end" subtitle="The note lands on the Coal end label" data={energy} grain="year" valueLabel="Solar and wind" compareLabel="Coal" compareIs="series" annotations={[{ index: 6, text: "Latest coal reading", on: "compare" }]} />
        <Span2><LineChart title="Signups by plan" subtitle="Team overtook Starter in June" dates={smDates} series={plans} highlight="team" source="Sample data" /></Span2>
        <Span2><LineChart title="Prices by region" subtitle="Six regions end within a point of each other" dates={smDates} series={close} kind="percent" source="Sample data" /></Span2>
        <Span2><ScatterPlot title="Ad spend vs revenue" subtitle="Email earns the most per dollar" data={spendData} xLabel="Ad spend" yLabel="Revenue" xKind="currency" yKind="currency" sizeLabel="Deals" highlight={["Acme", "Globex", "Initech", "Umbrella", "Hooli", "Stark"]} trend source="Sample data" /></Span2>
        <Span2><ScatterPlot title="500 items" subtitle="The cap: one mark per item, one shape per group" data={cloud} xLabel="Age" yLabel="Score" quadrants={{ x: 50, y: 60 }} source="Sample data" /></Span2>
        <LineChart title="Line with long names" subtitle="The names will not fit at the ends, so a key takes over" dates={smDates.slice(0, 6)} series={[{ key: "a", label: "Enterprise customers in North America", values: [1, 3, 4, 6, 7, 9] }, { key: "b", label: "Self-serve customers across Europe", values: [2, 2, 3, 3, 4, 5] }]} />
        <LineChart title="Line that joins gaps" subtitle="Joined on purpose, and the note says so" gaps="join" dates={smDates.slice(0, 6)} series={[{ key: "a", label: "Alpha", values: [120, null, 150, 170, null, 190] }, { key: "b", label: "Beta", values: [100, 105, null, 118, 124, 131] }]} />
        <LineChart title="Line loading" dates={[]} series={[]} status="loading" />
        <LineChart title="Line error" dates={[]} series={[]} status="error" onRetry={() => {}} />
        <LineChart title="Line empty" dates={smDates} series={[{ key: "a", label: "Alpha", values: months.map(() => null) }]} emptyText="No readings in this range yet." />
        <LineChart title="Line single" dates={smDates.slice(0, 1)} series={[{ key: "a", label: "Alpha", values: [120] }, { key: "b", label: "Beta", values: [90] }]} />
        <LineChart title="Line sparse" dates={smDates.slice(0, 3)} series={[{ key: "a", label: "Alpha", values: [120, 140, 150] }, { key: "b", label: "Beta", values: [90, 110, 95] }]} />
        <LineChart title="Line stopped early" subtitle="Beta ended in April" dates={smDates.slice(0, 6)} series={[{ key: "a", label: "Alpha", values: [120, 130, 125, 140, 150, 160] }, { key: "b", label: "Beta", values: [300, 320, 310, 330, null, null] }]} />
        <LineChart title="Line all negative" kind="percent" dates={smDates.slice(0, 5)} series={[{ key: "a", label: "Alpha", values: [-0.2, -0.25, -0.22, -0.3, -0.28] }, { key: "b", label: "Beta", values: [-0.26, -0.21, -0.29, -0.24, -0.27] }]} />
        <LineChart title="Line narrow percent" kind="percent" dates={smDates.slice(0, 5)} series={[{ key: "a", label: "Alpha", values: [0.0301, 0.0302, 0.0304, 0.0303, 0.0302] }, { key: "b", label: "Beta", values: [0.0304, 0.0303, 0.0301, 0.0302, 0.0303] }]} />
        <LineChart title="Line key with highlight" highlight="a" dates={smDates.slice(0, 6)} series={[{ key: "a", label: "Enterprise customers in North America", values: [1, 3, 4, 6, 7, 9] }, { key: "b", label: "Self-serve customers across Europe", values: [2, 2, 3, 3, 4, 5] }, { key: "c", label: "Partner-led customers across Asia", values: [3, 4, 3, 5, 4, 4] }]} />
        <MovingQuadrant />
        <ScatterPlot title="Scatter sizes" data={[{ label: "Big", x: 10, y: 10, size: 400 }, { label: "Mid", x: 20, y: 20, size: 100 }, { label: "Tiny", x: 30, y: 30, size: 1 }]} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Scatter stale highlight" highlight={["Nobody"]} data={spendData.slice(0, 9)} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Scatter partial group" data={[{ label: "One", x: 1, y: 2, group: "Named" }, { label: "Two", x: 2, y: 3 }, { label: "Three", x: 3, y: 5, group: "Named" }]} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Scatter ten groups" data={Array.from({ length: 10 }, (_, i) => ({ label: `P${i}`, x: i, y: i * 2, group: `G${i}` }))} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Bad data: no usable rows" data={[{ label: "No y", x: 1, y: null }, { label: "No x", x: null, y: 2 }]} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Scatter loading" data={[]} xLabel="X" yLabel="Y" status="loading" />
        <ScatterPlot title="Scatter error" data={[]} xLabel="X" yLabel="Y" status="error" onRetry={() => {}} />
        <ScatterPlot title="Scatter empty" data={[]} xLabel="X" yLabel="Y" emptyText="No accounts in this range yet." />
        <ScatterPlot title="Scatter single" data={[{ label: "Only one", x: 40, y: 12 }]} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Scatter sparse" trend data={[{ label: "One", x: 40, y: 12 }, { label: "Two", x: 60, y: 22 }, { label: "Three", x: 70, y: 18 }]} xLabel="X" yLabel="Y" />
        <ScatterPlot title="Bad data: scatter" data={[{ label: "Fine", x: 40, y: 12 }, { label: "No y", x: 50, y: null }, { label: "No x", x: null, y: 9 }, { label: "Also fine", x: 60, y: 30 }]} xLabel="X" yLabel="Y" />
        <Span2><TrendAreaChart title="Server load, 10,000 readings" subtitle="Drawn from 10,000 hourly points. Spikes kept" data={dense} grain="day" valueLabel="Requests per second" source="Sample data" /></Span2>
        <KpiSparkCard title="Signups" value={1284} delta={0.142} note="last 30 days" series={spark(30, 3)} showMinMax source="Sample data" />
        <PairedBars title="Money in vs out" subtitle="June spending ran above income" data={paired} aLabel="In" bLabel="Out" kind="currency" activeIndex={5} />
        <DeltaBars title="Sales by region" subtitle="This quarter vs last" data={[
          { label: "North", current: 42000, previous: 38500 }, { label: "South", current: 31000, previous: 34200 },
          { label: "East", current: 27500, previous: 21000 }, { label: "West", current: 18200, previous: 18000 }, { label: "Online", current: 9400, previous: 0 },
        ]} kind="currency" />
        <DeltaBars title="Change in support tickets" subtitle="Fewer tickets is better" mode="change" polarity="down-good" data={[
          { label: "Billing", current: 120, previous: 160 }, { label: "Login", current: 210, previous: 180 },
          { label: "Shipping", current: 95, previous: 99 }, { label: "Returns", current: 60, previous: 82 },
        ]} />
        <GoalProgress title="Annual savings goal" value={14200} goal={20000} kind="currency" pace={0.83} deadline="by Dec 31" milestones={[{ at: 10000, label: "$10K" }]} />
        <BudgetCard title="Monthly ad budget" used={3480} limit={4000} cta={{ label: "Details" }} />
        <BudgetCard title="Cloud spend" variant="strip" used={5600} limit={5000} delta={0.21} />
        <Span2><ShareState id={`visits${dark ? "-d" : ""}${brand ? "-b" : ""}`}><StackedBars title="Visits by channel" subtitle="Search still brings half of all visits" series={series} data={stacked} picker /></ShareState></Span2>
        <StackedBars title="Channel mix" subtitle="Share of visits" series={series} data={stacked} mode="percent" />
        <Span2><CalendarHeatmap title="Daily orders" subtitle="Weekdays carry most orders" data={days} unit="orders" source="Sample data" /></Span2>
        <RadialBars title="Spending by month" centerLabel="Spent this year" data={months.map((m, i) => ({ label: m, value: [120, 80, 340, 60, 90, 410, 70, 150, 260, 95, 60, 110][i] }))} maxSize={240} />
        <Span2><SparkTable title="Top products" subtitle="Sorted by revenue" kind="currency" rows={[
          { label: "Starter plan", sublabel: "Monthly", value: 21400, previous: 19800, series: spark(1600, 40) },
          { label: "Team plan", sublabel: "Annual", value: 18300, previous: 20100, series: spark(1700, -25) },
          { label: "Add-on seats", value: 6200, previous: 4100, series: spark(330, 22) },
          { label: "Support pack", value: 2100, previous: 0, series: [2100] },
        ]} /></Span2>
        <CategoryBreakdown title="Spend by category" data={[
          { label: "Payroll", value: 18400 }, { label: "Software", value: 6200 }, { label: "Ads", value: 4800 }, { label: "Travel", value: 2100 },
          { label: "Office", value: 900 }, { label: "Meals", value: 640 }, { label: "Misc", value: 300 },
        ]} />
        <Span2><SankeyFlow title="Where October's pay went" subtitle="A quarter went to savings" nodes={flowNodes} links={flowLinks} source="Sample data" /></Span2>
        <RangeBars title="Price range by plan" subtitle="Lowest to highest paid, with the average" data={[
          { label: "Starter", from: 9, to: 19, marker: 14 }, { label: "Team", from: 29, to: 59, marker: 41 },
          { label: "Business", from: 79, to: 149, marker: 102 }, { label: "Enterprise", from: 180, to: 240, marker: 205 },
        ]} kind="currency" sort={false} />
        <Span2><RangeBars variant="dumbbell" title="Wait time by clinic" subtitle="Minutes, last year vs this year. Shorter is better" polarity="down-good" fromLabel="2025" toLabel="2026" data={[
          { label: "Downtown", from: 42, to: 28 }, { label: "Northside", from: 35, to: 31 }, { label: "Lakeview", from: 22, to: 26 },
          { label: "Airport", from: 51, to: 33 }, { label: "Riverside", from: 30, to: null },
        ]} /></Span2>
        <SankeyFlow title="Loading flow" nodes={[]} links={[]} status="loading" />
        <SankeyFlow title="Single flow" nodes={flowNodes.slice(0, 2)} links={flowLinks.slice(0, 1)} height={160} />
        <RangeBars title="Single range" data={[{ label: "Starter", from: 9, to: 19 }]} kind="currency" />
        <RangeBars variant="dumbbell" title="Empty dumbbell" data={[]} emptyText="No clinics reported yet." />
        <SankeyFlow title="Flow error" nodes={[]} links={[]} status="error" onRetry={() => {}} />
        <TrendAreaChart title="Loading state" data={[]} status="loading" />
        <PairedBars title="Error state" data={[]} status="error" onRetry={() => {}} />
        <KpiSparkCard title="Single reading" value={42} series={[42]} delta={null} />
        <BulletChart title="Empty bullet" data={[]} />
        <Waterfall title="Waterfall loading" start={{ label: "Start", value: 0 }} steps={[]} status="loading" />
        <TrendAreaChart title="Sparse data" subtitle="Two readings so far" data={trend.slice(0, 2)} kind="currency" />
        <StackedBars title="Empty state" series={series} data={[]} emptyText="No visits in this range yet." />
        <div className="md:col-span-2 xl:col-span-1"><GoalProgress title="Goal reached" value={21000} goal={20000} kind="currency" /></div>
        <Span2><TrendAreaChart title="Bad data: trend" subtitle="Two readings are missing, so the line joins across them" kind="currency"
          events={[{ index: 5, text: "Event" }]}
          data={[4200, 4800, null, 5200, null, 5900, 6300, 6100].map((value, i) => ({ date: new Date(2026, i, 1), value }))} source="Sample data" /></Span2>
        <Span2><TrendAreaChart title="Bad data: forecast" subtitle="A gap right at the forecast start" forecastFrom={3}
          data={[10, 20, 30, null, 50, 60].map((value, i) => ({ date: new Date(2026, i, 1), value }))} source="Sample data" /></Span2>
        <Span2><TrendAreaChart title="Bad data: all forecast" subtitle="No reading before the forecast start" forecastFrom={1}
          data={[null, null, 30, 40].map((value, i) => ({ date: new Date(2026, i, 1), value }))} source="Sample data" /></Span2>
        <Span2><PairedBars title="Bad data: paired" subtitle="A negative month and a missing reading" kind="currency" activeIndex={1} data={[
          { label: "Jan", a: 2400, b: 1800 }, { label: "Feb", a: -900, b: 1500 }, { label: "Mar", a: 2100, b: null }, { label: "Apr", a: 1900, b: -600 },
        ]} /></Span2>
        <StackedBars title="Bad data: stacked" subtitle="A missing value and a negative one are not drawn" series={series} data={[
          { label: "Jan", values: [300, 200, 100, 40] }, { label: "Feb", values: [300, -100, 200, null] }, { label: "Mar", values: [320, 180, 90, 50] },
        ]} />
        <StackedBars title="Bad data: all negative" subtitle="Nothing to draw, but the data is not empty" series={series} data={[
          { label: "Jan", values: [-300, -200, -100, -40] }, { label: "Feb", values: [-250, -150, -90, -30] },
        ]} />
      </div>
    </section>
  );
}
const Span2 = ({ children }: { children: ReactNode }) => <div className="md:col-span-2">{children}</div>;
const Wide = ({ children }: { children: ReactNode }) => <div className="md:col-span-2 xl:col-span-3">{children}</div>;


function App() {
  const mode = location.hash.slice(1);
  return (
    <main>
      <div className={mode === "dark" ? "dark" : undefined}><div className="flex items-center justify-end bg-wc-page px-6 pt-4 font-wc"><ChartPrefs /></div></div>
      {mode === "brand" ? (<>
        <Set brand="example" title="Brand example, light" />
        <div className="dark"><Set brand="example" title="Brand example, dark" /></div>
      </>) : (<>
        {mode !== "dark" && <Set title="Light" />}
        {mode !== "light" && <Set dark title="Dark" />}
      </>)}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
