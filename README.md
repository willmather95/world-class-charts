# world-class-charts

22 React charts and KPI cards, plus a full dashboard page for desktop, phone and TV. Loading, empty and error states, dark mode and brand colors are built in. Every chart is plain SVG and HTML, so there is no chart library to install.

![A dashboard on a TV. The headline says November bookings brought in $186,400, 3.6% over goal. A stepped line shows what each channel added or took away.](docs/images/dashboard-tv.png)

The same page on [desktop](docs/images/dashboard.png) and on a [phone](docs/images/dashboard-phone.png). The company and its numbers are made up.

![Nine of the charts: revenue against a goal, market share, a budget, a waterfall and more](docs/images/charts.png)

15 of the charts work with the arrow keys. The other 7 show their values as text.

Built for React 19 and Tailwind CSS v4. MIT licensed.

## Install

Pick one.

**Copy the source (simplest).** From your app's folder:

```bash
git clone https://github.com/willmather95/world-class-charts ../world-class-charts
mkdir -p components
cp -R ../world-class-charts/src components/charts
```

**Install from GitHub.**

```bash
npm i github:willmather95/world-class-charts
```

The package ships TypeScript source, not a build. Your bundler compiles it. Vite works as is. On Next.js, add it to `next.config`:

```js
transpilePackages: ["world-class-charts"]
```

You need `react` and `tailwindcss` v4 in your app. Both are peer dependencies. TypeScript users also need `@types/react` and `moduleResolution: "bundler"`.

## Add tokens.css

Import `tokens.css` once, in your global CSS, right after Tailwind.

If you copied the source, point to that folder from your CSS file. In most apps the CSS sits one folder down:

```css
@import "tailwindcss";
@import "../components/charts/tokens.css";
```

If you installed the package, use the package path. Also add `@source`, because Tailwind does not scan `node_modules`. The path is relative to this CSS file, so adjust it to match your project:

```css
@import "tailwindcss";
@import "world-class-charts/tokens.css";
@source "../node_modules/world-class-charts/src";
```

## Import the components

Everything comes from one entry point. With the copied source, import from your own folder. The path is relative to the file you are editing:

```tsx
import { KpiSparkCard, TrendAreaChart } from "../components/charts";
```

With the package:

```tsx
import { KpiSparkCard, TrendAreaChart } from "world-class-charts";

const revenue = [
  { date: new Date(2026, 0, 15), value: 4200, compare: 3600 },
  { date: new Date(2026, 1, 15), value: 4900, compare: 3900 },
  { date: new Date(2026, 2, 15), value: 5600, compare: 4100 },
];

export function Dashboard() {
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2">
      <KpiSparkCard
        title="Signups"
        value={1284}
        delta={0.142}
        note="last 30 days"
        series={[90, 104, 98, 121, 133, 128, 142]}
      />
      <TrendAreaChart
        title="Monthly revenue"
        subtitle="Up 37% on last year"
        data={revenue}
        kind="currency"
        valueLabel="2026"
        compareLabel="2025"
      />
    </div>
  );
}
```

Write the takeaway in `subtitle`. The title names the measure. The subtitle says what it means.

Date labels use the runtime's time zone. When you server-render, the server and browser can disagree and React will report a hydration error. Pin the zone on the server, or render date charts on the client only.

## Build a whole dashboard

`DashboardPage` puts the result first, then what changed, then what needs attention. On a phone, what needs attention moves up to second. You write the opening words of the headline. `dashboardHeadline` adds the amount, the comparison with your goal and the color.

```tsx
import { BaselineBars, ClimbChart, DashboardPage, dashboardHeadline } from "world-class-charts";

const channels = [
  { label: "Google Ads", base: 54600, actual: 71800 },
  { label: "Email", base: 13300, actual: 17900 },
  { label: "Meta Ads", base: 34900, actual: 33100 },
];

export function Report() {
  return (
    <DashboardPage
      brand="Lakeside Climb"
      period="November compared with October"
      headline={dashboardHeadline({ lead: "November bookings brought in", actual: 122800, goal: 118000 })}
      attention={["Meta Ads revenue fell $1,800."]}
      hero={
        <ClimbChart
          title="What each channel added or took away"
          start={{ label: "October", value: 102800 }}
          end={{ label: "November", value: 122800 }}
          goal={118000}
          contributors={channels.map((c) => ({ label: c.label, value: c.actual - c.base }))}
        />
      }
      detail={
        <BaselineBars
          title="Revenue change"
          actualLabel="November"
          groups={[{ label: "Channels", comparedWith: "October", rows: channels }]}
        />
      }
    />
  );
}
```

Add `tv` for a wall screen. The page then fits one screen and drops the buttons, the detail and the footer. It does not reload its own data, so your app has to do that. To see the full sample, build the checker ([steps below](#docs)) and open `docs/harness/dist/dashboard.html`, adding `?tv` for the TV. Its code is in [`docs/harness/src/Dashboard.tsx`](docs/harness/src/Dashboard.tsx).

To check any dashboard you build, follow the [dashboard audit](docs/references/dashboard-audit.md). `perl scripts/offscale.pl FILE...` counts spacing and type sizes that are off the scale.

## Components

| Component | Use it for |
|---|---|
| `DashboardPage` | A whole page: the result, what changed and what needs attention |
| `ClimbChart` | What each part added or took away between two totals |
| `BaselineBars` | Groups measured against different baselines, on one scale |
| `TrendAreaChart` | One measure over time, with compare line, target and forecast |
| `PairedBars` | Two measures per period, such as in vs out |
| `StackedBars` | Parts of a total over time |
| `DeltaBars` | This vs last per item, or change around zero |
| `GoalProgress` | Progress to a goal, with a pace marker |
| `BudgetCard` | Used vs limit |
| `CategoryBreakdown` | Share by category |
| `RadialBars` | Months or places compared around a ring |
| `CalendarHeatmap` | Activity by day |
| `SparkTable` | Ranked table with sparklines |
| `KpiSparkCard` | One hero number with a sparkline |
| `StatStrip` | 2 to 5 headline numbers in a row |
| `RangeBars` | Low to high, or before vs after |
| `SankeyFlow` | Where a total goes |
| `SmallMultiples` | One measure split by group |
| `BulletChart` | Actual vs target on bands |
| `Waterfall` | How a start value becomes an end value |
| `SlopeChart` | Before vs after for a few items |
| `LineChart` | 2 to 6 series over time, labeled at the line ends |
| `ScatterPlot` | Two measures across up to 500 items, a shape per group |

Shared parts are exported too: `ChartCard`, `Tip`, `DataTable`, `ChartPrefs` and the `format.ts` number and date helpers.

## Dark mode and theming

Add `class="dark"` or `data-theme="dark"` to a parent element. The tokens switch for you. The charts do not follow the system setting on their own.

To apply a brand, remap the `--wc-*` tokens. Never pass hex values to a chart. Start from the [example brand](src/themes/brand-example.css), then follow the [theming guide](docs/references/theming.md). With the package, import the example as `world-class-charts/themes/brand-example.css`.

## Use it as an agent skill

`docs/SKILL.md` is a ready-made skill for Claude Code and other agents that read `SKILL.md` files. The file is in `docs/`, so link that folder, not the repo root. Clone the repo, then symlink:

```bash
git clone https://github.com/willmather95/world-class-charts ~/world-class-charts
mkdir -p ~/.claude/skills
ln -s ~/world-class-charts/docs ~/.claude/skills/world-class-charts
```

The templates stay in the clone, in `src/` one level above `SKILL.md`. The checker in `docs/harness/` works through the link.

## Docs

- [`docs/SKILL.md`](docs/SKILL.md): the full recipe, from picking a chart to shipping it
- [`docs/references/`](docs/references): guides for chart choice, formatting, labeling, interaction, accessibility, states, responsive layout, motion, dark mode, Recharts, dashboard audits and QA
- [`docs/harness/`](docs/harness): the checker, with a strict typecheck, a contrast test, Playwright and axe tests, and a Recharts demo

The checker lives in the repo, not in the installed package (the package ships `src`, `SKILL.md` and the references). Clone the repo to run it. It uses your installed Chrome, or set `CHROME_PATH`:

```bash
cd docs/harness
npm i
./build.sh
node contrast.mjs
./test.sh --project=chromium
```

## License

MIT. See [LICENSE](LICENSE).
