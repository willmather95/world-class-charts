import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";

const url = pathToFileURL(resolve("dist/dashboard.html")).href;
const open = async (page: Page, suffix = "") => {
  await page.goto("about:blank");
  await page.goto(url + suffix);
  await expect(page.locator("h1")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
};
const climb = (page: Page) => page.locator('[aria-roledescription="contribution chart"]');
const bars = (page: Page) => page.locator('[aria-roledescription="diverging bars"]');
const card = (page: Page, name: string) => page.locator(".wc-card").filter({ has: page.getByRole("heading", { name, exact: true }) });
const disclosure = (page: Page) => page.getByRole("button", { name: "Show revenue breakdown" });

async function checkLayout(page: Page) {
  const collisions = await page.evaluate(async () => {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const issues: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) issues.push("horizontal overflow");
    const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const boxes: { text: string; rect: DOMRect; top: number; bottom: number }[] = [];
    for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
      const text = n.textContent!.trim();
      const el = n.parentElement!;
      if (!text || getComputedStyle(el).visibility === "hidden" || el.closest(".sr-only, script, style, [data-wc-tip], table, .wc-keyhint")) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const rect of r.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        if (rect.left < -1 || rect.right > innerWidth + 1) issues.push(text + " off screen");
        if (parseFloat(getComputedStyle(el).fontSize) < 12) issues.push(text + " too small");
        // A Range includes leading above and below the CSS line box on macOS.
        const leading = Math.max(0, (rect.height - (parseFloat(getComputedStyle(el).lineHeight) || rect.height)) / 2);
        const top = rect.top + leading, bottom = rect.bottom - leading;
        for (const other of boxes) {
          const b = other.rect;
          if (Math.min(rect.right, b.right) - Math.max(rect.left, b.left) > 1 &&
              Math.min(bottom, other.bottom) - Math.max(top, other.top) > 1) issues.push(other.text + " and " + text);
        }
        boxes.push({ text, rect, top, bottom });
      }
    }
    for (const label of document.querySelectorAll("[data-scale-label]")) {
      if (label.getBoundingClientRect().height > 17) issues.push(label.textContent + " split tick");
    }
    for (const el of document.querySelectorAll("button")) {
      const rect = el.getBoundingClientRect();
      if (rect.width && Math.min(rect.width, rect.height) < 24) issues.push(el.textContent + " small target");
    }
    for (const row of document.querySelectorAll("[data-base-row]")) {
      const rail = row.querySelector("svg")!.getBoundingClientRect();
      for (const box of boxes) {
        const { rect } = box;
        if (rect.left < rail.right && rect.right > rail.left && rect.top < rail.bottom && rect.bottom > rail.top)
          issues.push(box.text + " covers a bar");
      }
    }
    return issues;
  });
  expect(collisions).toEqual([]);
}

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
  test(`labels, hit targets and reflow at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await expect(bars(page)).toBeVisible();
    if (width < 720) {
      await expect(climb(page)).toBeHidden();
      await expect(page.getByText("Meta Ads revenue fell $1,800.")).toBeInViewport();
      await expect(page.locator("[data-base-row]").first()).toBeInViewport();
      await disclosure(page).click();
    }
    await expect(climb(page)).toBeVisible();
    await checkLayout(page);
    await climb(page).focus();
    await expect(climb(page).locator("[data-readout]")).toContainText("Running total");
    const gap = await climb(page).evaluate(el=>el.querySelector("[data-readout]")!.getBoundingClientRect().top - el.querySelector("svg")!.getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(0);
    await checkLayout(page);
    await page.getByRole("button", { name: "Percent" }).click();
    await checkLayout(page);
    await open(page, "#cases");
    await checkLayout(page);
  });
}

test("drawn steps and endpoints reconcile to reported revenue and goal", async ({ page }) => {
  await open(page);
  const chart = climb(page);
  const levels = [163200, 180400, 185000, 188300, 186500, 186400];
  // Read SVG geometry, independent of the model used for the label text.
  const coords = await chart.evaluate(el => {
    const svg = el.querySelector("svg")!;
    const paths = Array.from(svg.querySelectorAll<SVGPathElement>("path[data-climb-step]"));
    return {
      start: svg.querySelector("circle:last-child")!.getAttribute("cy"),
      goal: svg.querySelector(":scope > line")!.getAttribute("y1"),
      steps: paths.map(path => {
        const a = path.getPointAtLength(0), b = path.getPointAtLength(path.getTotalLength());
        return [a.x, a.y, b.x, b.y];
      }),
    };
  });
  expect(coords.steps).toHaveLength(5);
  await expect(chart.locator("[data-climb-step]").first()).toHaveAttribute("d", /^M[\d.]+,[\d.]+ V[\d.]+ H[\d.]+$/);
  const start = Number(coords.start), goal = Number(coords.goal);
  expect(goal).toBeLessThan(start);
  const revenue = (y: number) => 163200 + (start - y) * 16800 / (start - goal);
  for (const [i, [a, from, b, to]] of coords.steps.entries()) {
    expect(a).toBeLessThan(b);
    if (i) expect(a).toBeCloseTo(coords.steps[i - 1][2], 2);
    expect(revenue(from)).toBeCloseTo(levels[i], 0);
    expect(revenue(to)).toBeCloseTo(levels[i + 1], 0);
  }
  await expect(chart).toContainText("+$17,200");
  await expect(chart).toContainText("−$100");
});

test("each comparison repeats the same labeled scale and change to length ratio", async ({ page }) => {
  await open(page);
  const groups = bars(page).locator("[data-comparison]");
  await expect(groups).toHaveCount(2);
  await expect(groups.first()).toContainText("Locations compared with goal");
  await expect(groups.last()).toContainText("Channels compared with October");
  for (const unit of ["Dollars", "Percent"]) {
    await page.getByRole("button", { name: unit }).click();
    const labels = await groups.first().locator("[data-scale-label]").allTextContents();
    expect(labels).toEqual(await groups.last().locator("[data-scale-label]").allTextContents());
    expect(labels).toContain(unit === "Dollars" ? "$0" : "0%");
    const rects = await bars(page).locator("[data-change]").evaluateAll(els => els.map(el => el.getBoundingClientRect().width));
    expect(rects[4] / rects[0]).toBeCloseTo(unit === "Dollars" ? 17200 / 6400 : (17200 / 54600) / (6400 / 180000), 2);
  }
  await expect(bars(page)).toContainText("+31.5%");
});

test("keyboard, spoken positions, highlights, and the alternate month view", async ({ page }) => {
  await open(page);
  for (const plot of [climb(page), bars(page)]) {
    const live = plot.locator("[data-wc-live]");
    await plot.focus();
    await expect(live).toContainText("1 of");
    await plot.press("Home");
    await expect(live).toContainText("1 of");
    await plot.press("ArrowRight");
    await expect(live).toContainText("2 of");
    await plot.press("h");
    await expect(live).toContainText("Highest");
    await expect(live).toContainText("Google Ads");
    await plot.press("l");
    await expect(live).toContainText("Lowest");
    await expect(live).toContainText("Meta Ads");
    await plot.press("End");
    await expect(live).toContainText("Direct");
    await plot.press("Escape");
    await expect(live).toHaveText("");
  }
  await page.getByRole("button", { name: "Monthly trend" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Dec 2025 to Nov 2026" })).toBeVisible();
  await expect(climb(page)).toBeHidden();
  await page.getByRole("button", { name: "What changed" }).press("Space");
  await expect(climb(page)).toBeVisible();
});

test("phone tap keeps the selected row and the optional climb runs uphill", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
  await open(page);
  await bars(page).locator("[data-base-row]").nth(2).tap();
  await expect(bars(page).locator("[data-wc-live]")).toContainText("Riverside");
  await disclosure(page).tap();
  const plot = climb(page);
  await plot.locator("[data-step-label]").nth(2).tap();
  await expect(plot.locator("[data-readout]")).toContainText("Organic search");
  const [start, end] = await plot.evaluate(el => {
    const dots = el.querySelectorAll("circle");
    return [dots[dots.length - 1], dots[dots.length - 2]].map(d => [d.cx.baseVal.value, d.cy.baseVal.value]);
  });
  expect(start[0]).toBeLessThan(end[0]);
  expect(start[1]).toBeGreaterThan(end[1]);
  await page.getByRole("heading", { name: "Revenue by channel" }).tap();
  await expect(plot.locator("[data-readout]")).toContainText("Net change");
  await page.close();
});

test("both tables sort and export full values on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await open(page);
  await disclosure(page).click();
  for (const title of ["Revenue change", "What each channel added or took away"]) {
    const section = card(page, title);
    await section.getByRole("button", { name: "View data" }).click();
    await expect(section.locator("table")).toContainText("Google Ads");
    const sort = section.getByRole("columnheader",{ name: title === "Revenue change" ? "Percent" : "Total", exact: true });
    await sort.getByRole("button").click();
    await expect(sort).toHaveAttribute("aria-sort", "descending");
    await expect(section.locator("tbody tr th").first()).toHaveText(title === "Revenue change" ? "Email" : "Organic search");
    const download = page.waitForEvent("download");
    await section.getByRole("button", { name: "Download CSV" }).click();
    const csv = await readFile((await (await download).path())!, "utf8");
    expect(csv).toContain("Google Ads");
    expect(csv).toContain("+$17,200");
    expect(csv).toContain("-$1,800");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await section.getByRole("button", { name: "Hide data" }).click();
  }
});

test("negative, mixed, missing, single, zero, gap and grouped data", async ({ page }) => {
  await open(page, "#cases");
  const costs = card(page, "Costs fell");
  await expect(costs).toContainText("Lower is better");
  await expect(costs.locator("[data-climb-step]").first()).toHaveAttribute("stroke", "var(--wc-positive)");
  await expect(card(page, "Mixed changes").locator("[data-climb-step]")).toHaveCount(3);
  await expect(card(page, "No change").locator("[data-step-label]")).toContainText("$0");
  await expect(card(page, "Below goal")).toContainText("Goal $150");
  const gap = card(page, "Missing and unexplained");
  await expect(gap).toContainText("No data for Item 2");
  await expect(gap.locator("[data-step-label]").last()).toContainText("Unexplained gap−$6");
  const many = card(page, "Ten contributors");
  await expect(many).toContainText("Other (3)");
  await expect(many.locator("tbody tr")).toHaveCount(12);
  await expect(card(page, "Missing total").locator("svg")).toHaveCount(0);
  const special = card(page, "New and missing");
  await special.getByRole("button", { name: "Percent" }).click();
  await expect(special.locator("[data-base-row]").first()).toContainText("New");
  await expect(special.locator("[data-base-row]").last()).toContainText("n/a");
  await expect(special.locator("[data-change]")).toHaveCount(0);
});

test("card and page states keep stale data out and retry restores data", async ({ page }) => {
  await open(page, "#cases");
  for (const name of ["climb", "bars"]) {
    await expect(card(page, "Loading " + name)).toHaveAttribute("aria-busy", "true");
    await expect(card(page, "Empty " + name)).toContainText("No data yet");
    await expect(card(page, "Failed " + name).getByRole("alert")).toBeVisible();
  }
  await card(page, "Failed climb").getByText("Try again").click();
  await expect(card(page, "Failed climb").locator("[data-wc-plot]")).toBeVisible();
  await expect(card(page, "Failed bars").locator("[data-wc-plot]")).toBeVisible();
  await open(page, "#loading");
  await expect(page.getByRole("main")).toHaveAttribute("aria-busy", "true");
  await expect(page.getByText("Needs attention")).toHaveCount(0);
  await open(page, "?empty#empty");
  await expect(page.getByText("No bookings in this period.")).toBeVisible();
  await open(page, "?clear#error");
  await page.getByText("Try again").click();
  await expect(page.getByText("Nothing needs attention")).toBeVisible();
});

for (const theme of ["light", "dark", "brand"]) {
  test(`axe, theme and reduced motion: ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "#" + theme);
    await expect(page.locator("[data-theme]")).toHaveAttribute("data-theme", theme === "dark" ? "dark" : "light");
    if (theme === "brand") await expect(page.locator("[data-brand]")).toHaveAttribute("data-brand", "example");
    expect(await climb(page).evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.filter(v => v.impact === "critical" || v.impact === "serious").map(v => v.id)).toEqual([]);
  });
}

test("forced colors keep plot outlines, labels and bars", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page);
  await page.keyboard.press("Tab");
  await bars(page).focus();
  await expect(bars(page)).toBeFocused();
  {
    expect(await bars(page).evaluate(el => getComputedStyle(el).outlineStyle)).toBe("solid");
    await expect(bars(page).locator("[data-change]").first()).toBeVisible();
  }
});
test("a small change stays small with a disclosed scale", async ({page})=>{
  await open(page,"#cases");
  const tiny = card(page,"Small increase");
  await expect(tiny).toContainText(/The axis starts at .+, not zero\./);
  const path = tiny.locator("[data-climb-step]");
  expect(await path.evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(2);
});

test("percent sort uses raw ratios and blanks last, tiny bars stay visible",async ({page})=>{
  await open(page,"#cases");
  const section = card(page,"Bookings");
  await expect(section).toBeVisible();
  const mark = section.locator("[data-base-row]").nth(1).locator("[data-change]");
  expect(await mark.evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(1);
  await section.getByRole("button",{name:"View data"}).click();
  const sort = section.getByRole("columnheader",{name:"Percent"}).getByRole("button");
  const items = section.locator("tbody tr th");
  await sort.click();
  await expect(items).toHaveText(["Growth","Small","Flat","Loss","New store","Missing"]);
  await sort.click();
  await expect(items).toHaveText(["Loss","Flat","Small","Growth","New store","Missing"]);
});

test("the selected view and open table survive crossing the phone breakpoint", async ({page}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const attention = page.getByRole("heading", { name: "Needs attention" });
  const position = () => attention.evaluate(el => el.getBoundingClientRect().top + scrollY);
  const before = await position();
  await page.getByRole("button", { name: "Monthly trend" }).click();
  expect(await position()).toBeCloseTo(before, 0);
  const monthly = card(page, "Dec 2025 to Nov 2026");
  await monthly.getByRole("button", { name: "View data" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await disclosure(page).click();
  await expect(monthly.getByRole("table")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(monthly.getByRole("button", { name: "Hide data" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Monthly trend" })).toHaveAttribute("aria-pressed","true");
});

test("system theme follows changes until the reader chooses", async ({page}) => {
  await page.emulateMedia({ colorScheme:"dark" });
  await open(page);
  const theme = page.locator("[data-theme]");
  await expect(theme).toHaveAttribute("data-theme","dark");
  await page.emulateMedia({ colorScheme:"light" });
  await expect(theme).toHaveAttribute("data-theme","light");
  await page.getByRole("button",{name:"Dark mode"}).click();
  await page.emulateMedia({ colorScheme:"dark" });
  await page.emulateMedia({ colorScheme:"light" });
  await expect(theme).toHaveAttribute("data-theme","dark");
});

test("patterns reach bars and horizontal breathing room separates benchmark and scale", async ({page}) => {
  await open(page);
  const overlays = bars(page).locator('rect[fill^="url"]');
  await expect(overlays).toHaveCount(9);
  await expect(overlays.first()).toBeHidden();
  await page.getByRole("button", { name: "Patterns" }).click();
  await expect(overlays.first()).toBeVisible();
  for (const width of [1024,1440,1920]) {
    await page.setViewportSize({width, height:900});
    const gap = await bars(page).locator("[data-scale-label]").first().evaluate(el=>
      el.getBoundingClientRect().left - el.parentElement!.previousElementSibling!.getBoundingClientRect().right);
    expect(gap).toBeGreaterThanOrEqual(20);
    await bars(page).focus();
    const padding = await bars(page).locator("[data-base-row]").first().evaluate(el=>getComputedStyle(el).paddingLeft);
    expect(padding).toBe("8px");
  }
});

for (const width of [320,390]) {
  test("phone data shows full numbers and a working scroll cue at " + width, async ({ page }) => {
    await page.setViewportSize({width, height:844});
    await open(page);
    const chart = card(page, "Revenue change");
    await chart.getByRole("button",{name:"View data"}).click();
    await expect(chart.getByText("Scroll sideways for all columns.")).toBeVisible();
    await expect(chart.getByRole("columnheader",{name:"goal / October"})).toBeVisible();
    const cells = await chart.getByRole("table").evaluate((table, count) => {
      const edge = table.parentElement!.getBoundingClientRect().right;
      return Array.from(table.querySelectorAll("tbody tr"), row => {
        const range = document.createRange();
        range.selectNodeContents(row.children[count - 1]);
        return range.getBoundingClientRect().right <= edge;
      });
    }, width === 390 ? 3 : 2);
    expect(cells).toEqual(Array(9).fill(true));
    const measurements = await chart.getByRole("table").evaluate(table=>{
      const wrap = table.parentElement!;
      const max = Math.max(...Array.from(table.querySelectorAll("td,th"), el=>el.getBoundingClientRect().height));
      wrap.scrollLeft = wrap.scrollWidth;
      return [max,wrap.scrollLeft,document.documentElement.scrollWidth];
    });
    expect(measurements[0]).toBeLessThan(60);
    expect(measurements[1]).toBeGreaterThan(100);
    expect(measurements[2]).toBe(width);
    const result = await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa","wcag22aa"]).analyze();
    expect(result.violations.map(v=>v.id)).toEqual([]);
  });
}

test("every ledge has the same depth of shade, so no block claims to be a total", async ({ page }) => {
  for (const suffix of ["", "#cases", "?tv"]) {
    await page.goto("about:blank"); await page.goto(url + suffix);
    const plots = await climb(page).evaluateAll(els => els.map(el => {
      const svg = el.querySelector("svg")!;
      return { height: svg.clientHeight, shades: [...svg.querySelectorAll<SVGRectElement>("[data-shade]")].map(r => r.getBBox()).map(b => [b.height, b.y + b.height]) };
    }));
    expect(plots.length).toBeGreaterThan(0);
    for (const plot of plots) {
      expect(new Set(plot.shades.map(s => s[0])).size).toBe(1);
      for (const [, bottom] of plot.shades) expect(bottom).toBeLessThanOrEqual(plot.height + 1);
    }
  }
});

for (const [name, width, height] of [["1080p", 1920, 1080], ["4K", 3840, 2160], ["720p", 1280, 720], ["laptop shape", 1366, 768], ["wide", 2560, 1080]] as const) {
  test(`TV fits one ${name} screen with type that reads across a room`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const suffix of ["?tv", "?tv&long", "?tv&clear#dark"]) {
      await open(page, suffix);
      await checkLayout(page);
      const seen = await page.evaluate(() => {
        const scale = new DOMMatrix(getComputedStyle(document.querySelector("[data-wc-tv] > div")!).transform).a;
        const out = { scrolls: document.documentElement.scrollHeight > innerHeight, off: [] as string[], small: [] as string[] };
        const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = nodes.nextNode(); n; n = nodes.nextNode()) {
          const el = n.parentElement!, text = n.textContent!.trim();
          if (!text || el.closest(".sr-only, script, style, table, .wc-keyhint")) continue;
          const range = document.createRange(); range.selectNodeContents(n);
          const box = range.getBoundingClientRect();
          if (!box.width) continue;
          if (box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth) out.off.push(text);
          // 1/60 of the screen height is 18px at 1080p.
          if (parseFloat(getComputedStyle(el).fontSize) * scale < innerHeight / 60) out.small.push(text);
        }
        return out;
      });
      expect(seen).toEqual({ scrolls: false, off: [], small: [] });
      await expect(page.getByRole("button")).toHaveCount(0);
      await expect(page.getByText(suffix.includes("clear") ? "Nothing needs attention" : "Northgate finished $1,400 short of goal.")).toBeVisible();
      await expect(page.getByText("Ad cost per booking")).toBeVisible();
    }
  });
}

test("the TV page passes axe in light and dark", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const suffix of ["?tv", "?tv#dark"]) {
    await open(page, suffix);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.filter(v => v.impact === "critical" || v.impact === "serious").map(v => v.id)).toEqual([]);
    const order = await new AxeBuilder({ page }).withRules(["heading-order"]).analyze();
    expect(order.violations.map(v => v.id)).toEqual([]);
  }
});

test("Tab follows the page from top to bottom on phones and desktop", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const tops = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, main [tabindex='0']")]
      .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && !el.closest("[inert]"))
      .map(el => el.getBoundingClientRect().bottom + scrollY));
    expect(tops.length).toBeGreaterThan(3);
    for (let i = 1; i < tops.length; i++) expect(tops[i]).toBeGreaterThan(tops[i - 1] - 48);
  }
});

test("only the rows the page flags are marked in red", async ({ page }) => {
  await open(page);
  const tint = (row: number) => bars(page).locator(`[data-base-row="${row}"]`).evaluate(el => el.style.background);
  expect(await tint(3)).toContain("negative");
  expect(await tint(7)).toContain("negative");
  expect(await tint(8)).toBe("");
});

test("a TV shows its loading, error and empty states on one screen", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const [state, text] of [["loading", "Dashboard"], ["error", "Couldn't load the dashboard"], ["empty", "No bookings in this period."]] as const) {
    await open(page, "?tv#" + state);
    await expect(page.locator("[data-wc-tv]")).toHaveCount(1);
    const note = page.getByText(text, { exact: true });
    await expect(note).toBeVisible();
    expect(await note.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(30);
  }
});

test("a TV page refills a screen that gets taller", async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 1400 });
  await open(page, "?tv");
  await page.setViewportSize({ width: 1080, height: 1920 });
  await expect.poll(() => page.locator("[data-wc-tv] > div").evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(1900);
});
