# Dashboard audit and redesign

Run this on every dashboard you build, restyle or review, after the charts are chosen and before
the QA rubric. It is the design-systems pass: it makes the page consistent, then makes it smaller.
Adapted to this kit's tokens from a design-audit prompt by
[Sujay Raj on X](https://x.com/sujay__raj/status/2137911182065639748).

## Default page

Start with `DashboardPage`. Pass the result of `dashboardHeadline` to `headline`. Never write
the result or choose its color by hand. Supply a lead, actual value and any known goal or prior
value. For costs, set `polarity="down-good"` on the charts and pass the same polarity to the helper.
Use `dashboardSupport` for a single contributor behind more than half the net change. It names
the comparison and stays silent when the numbers do not add up.

Pass up to three issues in `attention`. Use an empty list only after checking. Use `status` or
`empty` when data is unavailable. Set `embedded` inside a page that already has a main heading.

On wide screens, put `ClimbChart` under the headline. Name each ledge. Keep the start and end
totals, axis note and any unexplained gap visible. The scale covers at least about 12% of
the starting total, so a small change stays small. Above eight contributors, keep the seven largest absolute changes in their original
order. The table keeps every row.

Follow with `BaselineBars` and the stats. Name each benchmark and repeat the same scale.
Use `kind="number"` for counts. For rates pass ratios and `kind="percent"`. Show the difference
in points. Percent mode shows the relative change. Below 720px, show issues and bars first.
Open the climb and check that a gain still goes up from left to right.

Pass `flagged` to `BaselineBars` so the red rows match the "Needs attention" list. Without it,
every row that moved the wrong way turns red, even a $100 dip.

The climb's scale is zoomed. Keep the shade under each ledge at one depth. A fill down to the
floor reads as bars and exaggerates the change.

**On a TV, set `tv`.** Nobody scrolls or taps a wall screen. The page fits one screen, scales its
type to that screen and drops the controls, detail and footer. Put the update time in `period`.
Pass a bare `ClimbChart` with `height={224}` as the hero, five or six contributors at most, and up
to three stats. Name anything that matters in the dropped detail under `attention`. "Try again" is hidden too,
so the app must reload failed data itself. For a big
desktop monitor, leave `tv` off. To see one, build `docs/harness` and open `dist/dashboard.html?tv`.

## The four goals

1. **Consistency first.** Audit every component, color, state and level of hierarchy. Check
   alignment, borders and gaps by eye and in code. Every space comes from the scale below. No
   arbitrary values.
2. **Strengthen the system.** Name the token changes: variants, elevation, radius, shadow,
   interaction states. Set one type scale and one icon style.
3. **Usability.** Don Norman: affordance (what looks clickable is clickable, and nothing else
   does), feedback (every action shows a result), constraints (bad input is hard to make),
   mapping (controls sit next to what they change). Steve Krug: don't make me think. Remove
   anything that makes the reader pause, decode or hunt.
4. **Edit hard.** Delete redundant labels, weak hierarchy and decoration. Fewer, stronger
   elements. The page should feel inevitable, not designed.

## Scales

**Spacing: 4, 8, 12, 16, 24, 32, 48 px.** Tailwind: 1, 2, 3, 4, 6, 8, 12. Inside a card use 4 to
24. Between cards use 16 or 24. Between page sections use 32 or 48. Not allowed: 2, 6, 10, 14,
18, 20, 22, 28 and other in-between values. Use the same scale for gaps, padding and margins.
A 1px hairline or 2px focus ring counts as a border.

**Radius:** 24 card (`--wc-radius-card`), 12 tooltip and inner panel (`--wc-radius-tip`), 8
control, full for pills. Four values only. An inner panel never has a larger radius than the
box around it.

**Type (size / line-height / weight):**

| Role | Size | Line | Weight |
|---|---|---|---|
| Hero number | 44 | 48 | 600 |
| Large stat (desktop step of a KPI) | 36 | 40 | 600 |
| KPI number | 28 | 32 | 600 |
| Page title | 24 | 32 | 600 |
| Small stat, section title | 20 | 28 | 600 |
| Card title | 16 | 24 | 500 |
| Page body outside cards | 14 | 20 | 400 |
| Body in cards, table cell, label | 13 | 20 | 400 or 500 |
| Axis, pill, meta, source line | 12 | 16 | 400 or 500 |

Allowed sizes: 12, 13, 14, 16, 20, 24, 28, 36, 44. These match `labeling.md` (12px axes, 13px
body in cards) and `recharts.md`. Three weights only: 400, 500, 600. Tabular figures on every
number. Nothing under 12px.

**Elevation:** three levels. Level 0 is the page. Level 1 is the card: `--wc-shadow-card` plus
the 1px `--wc-hairline` ring, as `ChartCard` does. Level 2 is tooltips and menus. No other
elevation shadows and no gradients on data cards. Focus rings drawn with box-shadow are a
state, not elevation, and stay.

**Interaction states:** every control has rest, hover, active, focus-visible (2px ring) and
disabled. A card that opens a detail view gets one link, on its title. Make the whole card a link
only when it holds no other controls (a `ChartCard` has buttons and a focusable plot, so link
the title). Never a row of "View details" buttons.

**Icons:** one outline set (for example Lucide), 1.5px stroke, 16px in text and 20px in
controls, `currentColor`. No emoji in the interface. An icon earns its place only when it
replaces a word or speeds a scan; otherwise delete it.

## What to cut (common in vibecoded dashboards)

- "Welcome back" and "Here's an overview of..." copy. The title names the page; the subtitle
  gives the takeaway.
- Subtitles that restate the title ("This chart shows revenue over time").
- An emoji or icon on every card and heading.
- Several card styles on one row. One pattern per job.
- Repeated "View details" buttons with no clear destination.
- Legends a direct label could replace (`labeling.md`).
- Deltas without a stated comparison period.

## Deliverable

Every dashboard audit ends with these four parts, in this order:

1. **Before / after table.** One row per major change: what it was, what it is now, and the
   goal (1 to 4) or principle it serves. On a new build, "before" is your first draft.
2. **Specs used.** The spacing, radius, type and icon values the page now uses, with any
   departure from the scales above and why.
3. **Off-scale count.** Run `perl scripts/offscale.pl FILE...` (path from the repo root)
   on every file you changed (files, not folders). It checks CSS, JSX style objects and SVG
   attributes, px and rem, and Tailwind classes against the scales above. It prints each miss
   with its line and ends with `off-scale: N`. Exit 0 is clean, 1 is misses, 2 is a bad path. Report N from the
   run, not from reading the code. Target 0; name each value you keep and why. No file yet:
   write the page to a scratch file and run it on that.
4. **The redesigned page,** then the QA rubric (`qa-checklist.md`).

The templates are on these scales (checked 2026-12-29). One value is kept: a 92px margin in
`DeltaBars` that lines the axis up with the value column.
