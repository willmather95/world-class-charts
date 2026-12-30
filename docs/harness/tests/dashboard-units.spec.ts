import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { baselineTicks, climbSteps, compareRow, dashboardHeadline } from "../src/templates/dashboard";
import * as math from "../src/templates/dashboard";
import { createElement as el } from "react";
import { renderToString } from "react-dom/server";
import { DashboardPage, ClimbChart, BaselineBars } from "../src/templates";

const steps = (...values: (number | null)[]) => values.map((value, i) => ({ label: String(i), value }));

test("a bridge preserves order, signed changes, a flat step and the reported end", () => {
  const { steps: points } = climbSteps(100, 77, steps(-5, 0, 3, -20));
  expect(points.map(s => [s.from, s.value, s.to])).toEqual([
    [100, -5, 95], [95, 0, 95], [95, 3, 98], [98, -20, 78], [78, -1, 77],
  ]);
  expect(points.at(-1)?.gap).toBe(true);
  expect(climbSteps(0.1, 0.3, steps(0.2)).steps).toHaveLength(1);
  expect(climbSteps(0, 0.01, []).steps[0].value).toBe(0.01);
});

test("the smallest changes are grouped once and the unexplained amount stays separate", () => {
  const result = climbSteps(-10, 50, steps(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
  expect(result.steps).toHaveLength(9);
  expect(result.steps[7]).toMatchObject({ label: "Other (3)", value: 6, to: 45 });
  expect(result.steps[8]).toMatchObject({ gap: true, value: 5, to: 50 });
});

test("missing readings are excluded explicitly, never plotted as zero", () => {
  const result = climbSteps(0, 5, steps(null, NaN, 2, Infinity));
  expect(result.missing).toHaveLength(3);
  expect(result.steps.map(s => s.value)).toEqual([2, 3]);
  expect(climbSteps(null, 20, steps(10)).steps).toEqual([]);
  expect(climbSteps(20, null, steps(10)).steps).toEqual([]);
});

test("one zero-based scale covers gains, losses and all-zero rows", () => {
  for (const values of [[-12, -4], [0, 0], [0.2, 0.5], [-1800, 17200]]) {
    const ticks = baselineTicks(values);
    expect(ticks).toContain(0);
    expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values));
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values));
    expect(ticks.at(-1)).toBeGreaterThan(ticks[0]);
  }
  const row = (actual: number | null, base: number | null) => compareRow({ label: "", actual, base });
  expect(row(15, 0)).toEqual({ dollars: 15, percent: null, isNew: true });
  expect(row(null, 0)).toEqual({ dollars: null, percent: null, isNew: false });
  expect(row(-2, -4)).toEqual({ dollars: 2, percent: 0.5, isNew: false });
});

test("the headline makes only comparisons supported by the numbers", () => {
  const say = (actual: number | null, goal?: number, previous?: number) =>
    dashboardHeadline({ lead: "Sales reached", actual, goal, previous }).text;
  expect(say(186400, 180000)).toBe("Sales reached $186,400, 3.6% over goal.");
  expect(say(100, 100, 80)).toBe("Sales reached $100, on goal, up 25% from last period.");
  expect(say(80, 100, 100)).toBe("Sales reached $80, 20% under goal, down 20% from last period.");
  expect(say(0, 0, 0)).toBe("Sales reached $0, on goal, unchanged from last period.");
  expect(say(80, undefined, 0)).toBe("Sales reached $80, up $80 from last period.");
  expect(say(80, NaN)).toBe("Sales reached $80.");
  expect(say(null, 100)).toBe("No data for this period.");
});

for (const polarity of ["up-good", "down-good"] as const) {
  test("headline tones follow " + polarity, () => {
    const say = (actual: number, goal?: number, previous?: number) =>
      dashboardHeadline({ lead: "Total", actual, goal, previous, polarity });
    const up = polarity === "up-good" ? "positive" : "negative";
    const down = polarity === "up-good" ? "negative" : "positive";
    expect(say(120, 100).parts.at(-1)?.tone).toBe(up);
    expect(say(100, 120).parts.at(-1)?.tone).toBe(down);
    expect(say(100, 100).parts.at(-1)?.tone).toBe("neutral");
    expect(say(100).parts.map(p => p.tone)).toEqual(["neutral"]);
    expect(say(100, undefined, 120).parts.at(-1)?.tone).toBe(down);
    expect(say(100, 120, 80).parts.map(p => p.tone)).toEqual(["neutral", down, up]);
  });
}

test("a tiny change, negative goal and zero goal use honest amounts", () => {
  const say = (actual: number, goal: number) => dashboardHeadline({ lead: "Total", actual, goal }).text;
  expect(say(10000.01, 10000)).toContain("$0.01 over goal");
  expect(say(-11,-10)).toContain("10% under goal");
  expect(say(-1,0)).toContain("$1 under goal");
  expect(say(0,0)).toContain("on goal");
});

test("seeded cent inputs reconcile and money never leaks arithmetic noise", () => {
  let seed = 42;
  const cents = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % 20000001 - 10000000;
  let gaps = 0, badFormats = 0, missingCent = 0;
  for (let i = 0; i < 2000; i++) {
    const start = cents(), changes = Array.from({ length: i % 12 + 1 }, cents);
    const end = changes.reduce((a, b) => a + b, start);
    const rows = steps(...changes.map(v => v / 100));
    const result = climbSteps(start / 100, end / 100, rows);
    if (result.steps.some(s => s.gap)) gaps++;
    if (climbSteps(start / 100, (end + 1) / 100, rows).steps.at(-1)?.value !== .01) missingCent++;
    for (const s of result.steps) {
      if ([math.exact(s.to), math.exact(s.value, "currency", true)].some(v => /\.\d{3}/.test(v))) badFormats++;
    }
  }
  expect({ gaps, badFormats, missingCent }).toEqual({ gaps: 0, badFormats: 0, missingCent: 0 });
  expect(climbSteps(1200.1,1500.4,steps(100.1,100.1,100.1)).steps).toHaveLength(3);
  expect(math.exact(1200.1)).toBe("$1,200.10");
  expect(math.exact(26628.5714285714)).toBe("$26,628.57");
  expect(math.exact(25504.3500000001,"currency",true)).toBe("+$25,504.35");
});

test("Other hides only the smallest absolute values and keeps the order of the rest", () => {
  const result = climbSteps(0, 18, steps(-1,2,6,4,3,-5,8,9,10,-18));
  expect(result.steps.map(s => s.value)).toEqual([6,4,-5,8,9,10,-18,4]);
  expect(result.steps.at(-1)?.other).toBe(true);
  const html = renderToString(el(ClimbChart, { title:"Sales", start:{label:"A",value:0}, end:{label:"B",value:10}, contributors:steps(1,1,1,1,1,1,1,1,1,1) }));
  expect(html).toContain("Largest change: 0 +$1");
  expect(html).not.toContain("Largest change: Other");
});

test("rates change by points on all three surfaces", () => {
  expect(dashboardHeadline({lead:"Rate",actual:.12,goal:.1,kind:"percent"}).text).toContain("2 pts over goal");
  expect(renderToString(el(ClimbChart, { title:"Rate", start:{label:"A", value:.1}, end:{label:"B", value:.12}, kind:"percent", contributors:steps(.02) }))).toContain("+2 pts");
  expect(renderToString(el(BaselineBars, { title:"Rate", kind:"percent", groups:[{label:"Ads",comparedWith:"goal",rows:[{label:"A",actual:.12,base:.1}]}] }))).toContain("+2 pts");
});

test("bookings use counts and zero to zero is flat", () => {
  const html = renderToString(el(BaselineBars, { title:"Bookings", kind:"number", groups:[{label:"Stores",comparedWith:"goal",rows:[{label:"A",actual:12,base:8}]}] }));
  expect(html).toContain("Amount");
  expect(html).not.toContain("$");
  expect(compareRow({label:"",actual:0,base:0})).toEqual({dollars:0,percent:0,isNew:false});
});

test("only a single majority contributor earns a support line", () => {
  const line = (end: number, ...values: (number|null)[]) => math.dashboardSupport({start:100,end,previousLabel:"October",contributors:steps(...values)});
  expect(line(110,6,4)).toBe("0 drove most of the gain over October.");
  expect(line(90,-6,-4)).toBe("0 drove most of the decline from October.");
  for (const result of [line(110,5,5),line(110,-10,5),line(110,6,7,-3),line(100,1,-1),line(110,null,7)]) expect(result).toBeUndefined();
});

test("server output includes both layouts and embedded headings without empty alerts", () => {
  const props = {brand:"Brand",period:"Month",headline:dashboardHeadline({lead:"Sales",actual:10,goal:12}),hero:"Steps",detail:el(BaselineBars,{title:"Changes",groups:[{label:"Items",comparedWith:"goal",rows:[{label:"Gross",actual:10,base:12}]}]}),attention:[false," ",null] as const};
  const html = renderToString(el("div",null,el(DashboardPage,props),el(DashboardPage,{...props,embedded:true})));
  expect(html.match(/<main\b/g)).toHaveLength(1);
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  expect(html.match(/Steps/g)).toHaveLength(2);
  expect(html.match(/Nothing needs attention/g)).toHaveLength(2);
  expect(html).toContain("text-wc-negative-ink");
  expect(html).toContain("@min-[720px]:block");
  const levels = Array.from(html.matchAll(/<h([1-6])\b/g), m=>Number(m[1]));
  expect(levels.filter(n => n === 4)).toHaveLength(2);
  expect(levels.filter((n,i)=>i && n>levels[i-1]+1)).toEqual([]);
});

test("fractions that add up never draw a gap, and support still names the leader", () => {
  expect(climbSteps(0, 100, steps(100 / 3, 100 / 3, 100 / 3)).steps.map(s => [s.value, s.to])).toEqual([[33.33, 33.33], [33.33, 66.67], [33.33, 100]]);
  let seed = 7, gaps = 0, wrongEnd = 0;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - .5) * 1e5;
  for (let i = 0; i < 6000; i++) {
    const kind = (["currency", "percent", "number"] as const)[i % 3], start = rand();
    const parts = Array.from({ length: i % 12 + 1 }, () => rand() / 7);
    const end = parts.reduce((a, b) => a + b, start);
    const result = climbSteps(start, end, steps(...parts), kind).steps;
    if (result.some(s => s.gap)) gaps++;
    if (result.at(-1)!.to !== math.rounded(end, kind)) wrongEnd++;
  }
  expect({ gaps, wrongEnd }).toEqual({ gaps: 0, wrongEnd: 0 });
  expect(climbSteps(0, 99, steps(100 / 3, 100 / 3, 100 / 3)).steps.at(-1)).toMatchObject({ gap: true, value: -1 });
  expect(math.dashboardSupport({ start: 0, end: 100, previousLabel: "October",
    contributors: [{ label: "Ads", value: 200 / 3 }, { label: "Email", value: 100 / 6 }, { label: "Direct", value: 100 / 6 }] })).toBe("Ads drove most of the gain over October.");
});

test("tiny amounts never print as zero and one point is singular", () => {
  expect(math.exact(.00004, "percent")).toBe("<0.01%");
  expect(math.exact(.004)).toBe("<$0.01");
  expect(math.exact(-.004, "currency", true)).toBe(">\u2212$0.01");
  expect(math.exact(.00004, "percent", true)).toBe("<0.01 pts");
  expect(math.exact(1e-12)).toBe("$0");
  expect(dashboardHeadline({ lead: "Rate", actual: .11, goal: .1, kind: "percent" }).text).toContain("1 pt over goal");
});

test("an embedded TV page adds no second main, and the climb table ends without noise", () => {
  const props = { brand: "B", period: "P", headline: dashboardHeadline({ lead: "Sales reached", actual: 1 }), attention: [], detail: "D" } as const;
  expect(renderToString(el(DashboardPage, { ...props, tv: true }))).toContain("<main");
  expect(renderToString(el(DashboardPage, { ...props, tv: true, embedded: true }))).not.toContain("<main");
  const html = renderToString(el(ClimbChart, { title: "S", start: { label: "A", value: 98765432.1 }, end: { label: "B", value: 0 }, contributors: steps(-98765432, -.07, -.03) }));
  expect(html).not.toMatch(/<td[^>]*>&[lg]t;/);
});

// Next.js server pages import index.ts. A file without "use client" that uses a React hook, or calls
// a function from a "use client" file, fails `next build`.
test("server-safe files stay free of hooks and client-only helpers", () => {
  const dir = new URL("../src/templates/", import.meta.url);
  const files = readdirSync(dir).filter(f => /\.tsx?$/.test(f) && f !== "index.ts");
  const read = (f: string) => readFileSync(new URL(f, dir), "utf8");
  const isClient = (f: string) => read(f).startsWith('"use client"');
  const server = files.filter(f => !isClient(f));
  expect(server).toEqual(expect.arrayContaining(["dashboard.ts", "format.ts", "math.ts"]));
  const bad: string[] = [];
  for (const f of server) for (const [, names, from] of read(f).matchAll(/(?:import|export)\s+(?!type\b)([^;]*?)\s+from\s+"([^"]+)"/g)) {
    const values = names.replace(/[{}]/g, "").split(",").filter(n => n.trim() && !n.trim().startsWith("type "));
    const target = files.find(x => x.replace(/\.tsx?$/, "") === from.replace("./", ""));
    if (values.length && (from === "react" || (target && isClient(target)))) bad.push(`${f} <- ${from}`);
  }
  expect(bad).toEqual([]);
});
