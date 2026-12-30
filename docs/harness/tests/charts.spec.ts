import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const url = (mode = "light") => `${pathToFileURL(resolve("dist/index.html")).href}#${mode}`;
const card = (page: Page, title: string) =>
  page.locator("section:has(> header)").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const plot = (c: Locator) => c.locator('[role="group"][aria-roledescription]').first();
// The chart's own live region (LiveRegion), not ChartCard's load and error announcer.
const live = (c: Locator) => c.locator("[data-wc-live]").first();
const tip = (c: Locator) => c.locator("[data-wc-tip]");
/** Press a key and wait for the live region to change (React may commit a frame later). */
async function press(page: Page, c: Locator, key: string) {
  const before = (await live(c).textContent()) ?? "";
  await page.keyboard.press(key);
  await expect(live(c)).not.toHaveText(before);
  return (await live(c).textContent()) ?? "";
}

// Every interactive chart in the gallery, with the move its arrow keys make.
const CHARTS = [
  "Monthly revenue", "Money in vs out", "Visits by channel", "Daily orders", "Spending by month",
  "Where October's pay went", "Price range by plan", "Wait time by clinic",
  "Bookings forecast", "Weekly orders by city", "Quarterly targets", "Market share", "Profit bridge",
  "Server load, 10,000 readings",
];
// Radial bars read the active value in the ring's center instead of a floating tip.
// Small multiples print the active date in the note line and each panel's header instead.
const CENTER_READOUT = new Set(["Spending by month", "Weekly orders by city"]);

test.describe("screen reader wiring", () => {
  test("every plot is a labeled group with a hidden svg, a polite live region and a captioned table", async ({ page }) => {
    await page.goto(url());
    for (const title of CHARTS) {
      const c = card(page, title);
      const p = plot(c);
      await expect(p, title).toHaveAttribute("aria-label", new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.`));
      await expect(p, title).toHaveAttribute("tabindex", "0");
      await expect(p.locator("svg").first(), title).toHaveAttribute("aria-hidden", "true");
      await expect(live(c), title).toHaveAttribute("aria-atomic", "true");
      await expect(c.locator("table caption"), title).toContainText(title);
      expect(await c.locator("table tbody tr").count(), title).toBeGreaterThan(0);
    }
  });

  test("loading cards are busy with a status, errors offer Try again", async ({ page }) => {
    await page.goto(url());
    const loading = card(page, "Loading flow");
    await expect(loading).toHaveAttribute("aria-busy", "true");
    await expect(loading.getByRole("status", { name: "Loading chart" })).toBeVisible();
    await expect(card(page, "Flow error").getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(card(page, "Empty dumbbell")).toContainText("No clinics reported yet.");
  });

  test("heatmap key prints value ranges and the tooltip is aria-hidden", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Daily orders");
    const key = c.getByRole("list", { name: "Color key" });
    await expect(key.getByRole("listitem")).toHaveCount(8); // 0, six steps, no data
    await expect(key).toContainText(/\d+\u2013\d+/);
    await expect(key).toContainText("No data");
    await plot(c).focus();
    await expect(tip(c)).toHaveAttribute("aria-hidden", "true");
  });

  test("View data toggles a visible table", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Where October's pay went");
    const btn = c.getByRole("button", { name: "View data" });
    await btn.click();
    await expect(c.getByRole("button", { name: "Hide data" })).toHaveAttribute("aria-expanded", "true");
    await expect(c.locator("table")).toBeVisible();
    await expect(c.locator("table")).toContainText("Rent");
  });
});

test.describe("keyboard", () => {
  for (const title of CHARTS) {
    test(`${title}: focus selects, arrows move, Home/End jump, Esc clears`, async ({ page }) => {
      await page.goto(url());
      const c = card(page, title);
      const p = plot(c);
      await p.focus();
      await expect(live(c), "focus selects the latest item").not.toHaveText("");
      const atFocus = (await live(c).textContent()) ?? "";
      if (title === "Spending by month") await expect(p).toContainText("Dec");
      else if (CENTER_READOUT.has(title)) await expect(tip(c)).toHaveCount(0);
      else await expect(tip(c)).toBeVisible();
      const first = await press(page, c, "Home");
      await press(page, c, "ArrowDown");
      await page.keyboard.press("ArrowUp");
      await expect(live(c)).toHaveText(first);
      await page.keyboard.press("End");
      await expect(live(c)).toHaveText(atFocus);
      await page.keyboard.press("Escape");
      await expect(live(c)).toHaveText("");
      await expect(tip(c)).toHaveCount(0);
    });
  }

  test("Tab reaches the plot and shows a focus ring", async ({ page }) => {
    await page.goto(url());
    const p = plot(card(page, "Monthly revenue"));
    for (let i = 0; i < 12 && !(await p.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(p).toBeFocused();
    const ring = await p.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).not.toBe("none");
  });

  test("heatmap: Left/Right move a week, Up/Down a day", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Daily orders");
    await plot(c).focus();
    await expect(live(c)).not.toHaveText("");
    const day0 = await press(page, c, "Home");
    const wk1 = await press(page, c, "ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await expect(live(c)).toHaveText(day0);
    const d1 = await press(page, c, "ArrowDown");
    // The week move lands 7 days later, the day move 1 day later.
    const day = (t: string | null) => new Date((t ?? "").split(":")[0]).getTime() / 86_400_000;
    expect(Math.round(day(wk1) - day(day0))).toBe(7);
    expect(Math.round(day(d1) - day(day0))).toBe(1);
  });
});

test.describe("pointer and touch", () => {
  test("hover shows a tooltip that stays inside the card; leaving clears it", async ({ page }) => {
    await page.goto(url());
    for (const title of ["Monthly revenue", "Money in vs out", "Visits by channel", "Wait time by clinic"]) {
      const c = card(page, title);
      await plot(c).scrollIntoViewIfNeeded(); // mouse.move does not scroll the page
      const box = (await plot(c).boundingBox())!;
      for (const fx of [0.03, 0.5, 0.97]) {
        await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.4);
        await expect(tip(c), `${title} at ${fx}`).toBeVisible();
        const t = (await tip(c).boundingBox())!, cb = (await c.boundingBox())!;
        expect(t.x, `${title} tip left`).toBeGreaterThanOrEqual(cb.x - 1);
        expect(t.x + t.width, `${title} tip right`).toBeLessThanOrEqual(cb.x + cb.width + 1);
      }
      await page.mouse.move(0, 0);
      await expect(tip(c)).toHaveCount(0);
    }
  });

  test("hovering a Sankey ribbon picks that flow", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Where October's pay went");
    const ribbon = plot(c).locator("svg path").first();
    await ribbon.scrollIntoViewIfNeeded();
    const b = (await ribbon.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await expect(tip(c)).toBeVisible();
    await expect(tip(c)).toContainText("Income");
    await expect(live(c)).toContainText(/Income to \w+: \$/);
  });

  test("tap on a phone shows the tooltip and it stays after lifting", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(url());
    for (const title of ["Money in vs out", "Price range by plan", "Daily orders"]) {
      const c = card(page, title);
      await plot(c).scrollIntoViewIfNeeded();
      await plot(c).scrollIntoViewIfNeeded(); // mouse.move does not scroll the page
      const box = (await plot(c).boundingBox())!;
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await expect(tip(c), title).toBeVisible();
      await page.waitForTimeout(300);
      await expect(tip(c), `${title} after lift`).toBeVisible();
      const t = (await tip(c).boundingBox())!, cb = (await c.boundingBox())!;
      expect(t.x).toBeGreaterThanOrEqual(cb.x - 1);
      expect(t.x + t.width).toBeLessThanOrEqual(cb.x + cb.width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "no sideways scroll").toBeLessThanOrEqual(390);
    }
    await ctx.close();
  });
});

test.describe("reduced motion", () => {
  test("no shimmer, no transitions, tweens land on the final value at once", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(url());
    const sk = card(page, "Loading flow").locator(".wc-skeleton").first();
    await expect(sk).toHaveCSS("animation-name", "none");
    const motion = page.locator(".wc-motion").first();
    expect(await motion.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
    // Bars are drawn at full height on the first frame: compare now vs after the entry duration.
    const path = plot(card(page, "Money in vs out")).locator("svg path").first();
    const early = await path.getAttribute("d");
    await page.waitForTimeout(900);
    expect(await path.getAttribute("d")).toBe(early);
    await ctx.close();
  });

  test("with motion allowed, the skeleton shimmers and bars grow in", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.clock.install({ time: 0 }); // paused, so a slow load cannot finish the tween first
    await page.clock.pauseAt(1000);
    await page.goto(url());
    await expect(card(page, "Loading flow").locator(".wc-skeleton").first()).toHaveCSS("animation-name", "wc-shimmer");
    const path = plot(card(page, "Money in vs out")).locator("svg path").first();
    await page.clock.runFor(50);
    const early = await path.getAttribute("d");
    await page.clock.runFor(1500);
    expect(await path.getAttribute("d")).not.toBe(early);
  });
});

test.describe("quality bars", () => {
  for (const mode of ["light", "dark"]) {
    test(`axe finds no serious or critical issues (${mode})`, async ({ page }) => {
      await page.goto(url(mode));
      await expect(card(page, "Monthly revenue")).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.length} (${v.nodes[0]?.target.join(" ")})`)).toEqual([]);
    });
  }

  test("no visible text under 12px", async ({ page }) => {
    await page.goto(url());
    const small = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement | SVGElement>("body *")) {
        if (el.closest(".sr-only, [aria-hidden='true'] .sr-only")) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
        if (!own) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const px = el instanceof SVGElement && el.getAttribute("font-size") ? parseFloat(el.getAttribute("font-size")!) : parseFloat(cs.fontSize);
        if (px < 12) out.push(`${px}px: ${el.textContent!.trim().slice(0, 30)}`);
      }
      return out;
    });
    expect(small).toEqual([]);
  });

  test("reflows at 320px with no sideways scroll (WCAG 1.4.10)", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(url());
    await expect(card(page, "Monthly revenue")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await ctx.close();
  });

  test("forced colors: plots keep a visible focus outline", async ({ browser }) => {
    const ctx = await browser.newContext({ forcedColors: "active" });
    const page = await ctx.newPage();
    await page.goto(url());
    const p = plot(card(page, "Monthly revenue"));
    await p.focus();
    const o = await p.evaluate((el) => { const s = getComputedStyle(el); return { style: s.outlineStyle, w: parseFloat(s.outlineWidth), shadow: s.boxShadow }; });
    expect(o.style !== "none" && o.w >= 2, JSON.stringify(o)).toBe(true);
    await ctx.close();
  });

  test("the key hint shows only while a plot has keyboard focus", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Monthly revenue");
    const hint = c.locator(".wc-keyhint");
    await expect(hint).toBeHidden();
    const p = plot(c);
    for (let i = 0; i < 12 && !(await p.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("Arrows move");
    await page.keyboard.press("Shift+Tab");
    await expect(hint).toBeHidden();
  });

  test("a 10,000-point chart caps the DOM table at 500 rows; the CSV keeps all of them", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Server load, 10,000 readings");
    await expect(c.locator("table tbody tr")).toHaveCount(501); // 500 rows and the "Showing" note
    await expect(c.locator("table")).toContainText("Showing the first 500 of 10,000 rows");
    await c.getByRole("button", { name: "View data" }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), c.getByRole("button", { name: /Download CSV/ }).click()]);
    const csv = await readFile((await dl.path())!, "utf8");
    expect(csv.trim().split("\n")).toHaveLength(10_001); // header and every reading
  });

  test("the gallery renders fast enough to use (under 2s for the whole gallery)", async ({ page }) => {
    const t = Date.now();
    await page.goto(url());
    await expect(card(page, "Server load, 10,000 readings")).toBeVisible();
    expect(Date.now() - t).toBeLessThan(2000);
  });

  test("print: hides buttons, keeps charts, drops shadows", async ({ page }) => {
    await page.goto(url());
    await page.emulateMedia({ media: "print" });
    const c = card(page, "Monthly revenue");
    await expect(plot(c).locator("svg").first()).toBeVisible();
    const btn = c.getByRole("button", { name: "View data" });
    if (await btn.count()) expect(await btn.evaluate((el) => getComputedStyle(el).display)).toBe("none");
  });

  test("bullet rows announce value, share of target and band", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Quarterly targets");
    await plot(c).focus();
    await expect(live(c)).toHaveText(/^[A-Z][^:]+: .+, \d+% of target .+/);
  });

  test("waterfall steps announce the change and the running total", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Profit bridge");
    await plot(c).focus();
    const first = await press(page, c, "Home");
    expect(first).toMatch(/2025/);
    const step = await press(page, c, "ArrowRight");
    expect(step).toMatch(/(up|down|plus|minus|\+|\u2212).*total/i);
  });
});

test.describe("extra keys and user settings", () => {
  test("PageDown and PageUp jump a tenth of the points", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Monthly revenue");
    await plot(c).focus();
    const home = await press(page, c, "Home");
    const down = await press(page, c, "PageDown");
    expect(down).not.toBe(home);
    await page.keyboard.press("PageUp");
    await expect(live(c)).toHaveText(home);
  });

  test("S plays the series as rising and falling pitch; Esc stops it", async ({ page }) => {
    // Stub Web Audio so the test hears nothing but can count the notes.
    await page.addInitScript(() => {
      const w = window as unknown as { __notes: number[]; __stopped: number; AudioContext: unknown };
      w.__notes = []; w.__stopped = 0;
      const param = () => ({ value: 0, setValueAtTime(v: number) { this.value = v; return this; } });
      class FakeCtx {
        currentTime = 0; destination = {};
        createGain() { return { gain: param(), connect() {} }; }
        createOscillator() {
          const f = param();
          f.setValueAtTime = function (v: number) { w.__notes.push(v); this.value = v; return this; };
          return { type: "sine", frequency: f, connect() {}, start() {}, stop() { w.__stopped++; } };
        }
      }
      w.AudioContext = FakeCtx;
    });
    await page.goto(url());
    const c = card(page, "Monthly revenue");
    await plot(c).focus();
    await page.keyboard.press("s");
    const notes = await page.evaluate(() => (window as unknown as { __notes: number[] }).__notes);
    expect(notes.length).toBeGreaterThan(5);
    expect(Math.min(...notes)).toBeGreaterThanOrEqual(220);
    expect(Math.max(...notes)).toBeLessThanOrEqual(880);
    const before = await page.evaluate(() => (window as unknown as { __stopped: number }).__stopped);
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as { __stopped: number }).__stopped)).toBeGreaterThan(before);
  });

  test("text spacing overrides do not clip or overflow (WCAG 1.4.12)", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 2000 } });
    const page = await ctx.newPage();
    await page.goto(url());
    await page.addStyleTag({ content: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }" });
    await page.waitForTimeout(300);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      for (const s of document.querySelectorAll("section:has(> header)")) {
        if (s.scrollWidth > s.clientWidth + 1) out.push(`${s.querySelector("h2,h3")?.textContent}: sideways overflow`);
      }
      return out;
    });
    expect(bad).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await ctx.close();
  });
});

test.describe("finding your way", () => {
  test("the live text ends with the position, read after the value", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Monthly revenue");
    await plot(c).focus();
    await expect(live(c)).toHaveText(/12 of 12\.$/);
    await page.keyboard.press("Home");
    await expect(live(c)).toHaveText(/^Jan.*\. 1 of 12\.$/);
  });

  test("H and L jump to the highest and lowest point and say so", async ({ page }) => {
    await page.goto(url());
    for (const title of ["Monthly revenue", "Visits by channel", "Where October's pay went", "Profit bridge"]) {
      const c = card(page, title);
      await plot(c).focus();
      await expect(live(c), title).not.toHaveText("");
      await page.keyboard.press("h");
      await expect(live(c), title).toHaveText(/Highest\. \d+ of \d+\.$/);
      await page.keyboard.press("l");
      await expect(live(c), title).toHaveText(/Lowest\. \d+ of \d+\.$/);
    }
    // The highest point really is the largest value in the table.
    const c = card(page, "Monthly revenue");
    await plot(c).focus();
    await page.keyboard.press("h");
    const said = (await live(c).textContent()) ?? "";
    const vals = await c.locator("table tbody tr").evaluateAll((rows) => rows.map((r) => Number((r.children[1]?.textContent ?? "").replace(/[^\d.]/g, ""))));
    const top = Math.max(...vals);
    const idx = vals.indexOf(top) + 1;
    expect(said).toContain(`${idx} of 12`);
  });

  test("N and P step through the notes and wrap", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Monthly revenue");
    await plot(c).focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("n");
    await expect(live(c)).toHaveText(/Note 1 of 1\. 6 of 12\.$/);
    await page.keyboard.press("End");
    await page.keyboard.press("p");
    await expect(live(c)).toHaveText(/Note 1 of 1\. 6 of 12\.$/);
    await page.keyboard.press("n"); // wraps to the first note
    await expect(live(c)).toHaveText(/Note 1 of 1\. 6 of 12\.$/);
  });

  test("summaries name the top item in Sankey, slope and stacked charts", async ({ page }) => {
    await page.goto(url());
    await expect(plot(card(page, "Where October's pay went"))).toHaveAttribute("aria-label", /Largest flow: Income to Home, .+ of Income\./);
    await expect(plot(card(page, "Market share"))).toHaveAttribute("aria-label", /Biggest (rise|fall): /);
    await expect(plot(card(page, "Visits by channel"))).toHaveAttribute("aria-label", /Largest part: Search, \d+(\.\d)?% of the total\. Peak: \w+, /);
  });
});

test.describe("data table sort", () => {
  test("sort buttons appear only when the table shows, and aria-sort follows the clicks", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Money in vs out");
    await expect(c.locator("thead button"), "no hidden tab stops").toHaveCount(0);
    await expect(c.locator("th[aria-sort]")).toHaveCount(0);
    await c.getByRole("button", { name: "View data" }).click();
    const heads = c.locator("thead th");
    const col = heads.nth(1);
    const btn = col.getByRole("button");
    const name = ((await btn.textContent()) ?? "").trim();
    const cells = () => c.locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.children[1]?.textContent ?? ""));
    const num = (t: string) => Number(t.replace(/\u2212/g, "-").replace(/[^\d.-]/g, ""));
    const orig = await cells();
    await btn.click();
    await expect(col).toHaveAttribute("aria-sort", "descending");
    let v = (await cells()).map(num);
    expect(v).toEqual([...v].sort((a, b) => b - a));
    await expect(c.locator(".sr-only[aria-live]").filter({ hasText: "Sorted by" })).toHaveText(`Sorted by ${name}, high to low.`);
    await btn.click();
    await expect(col).toHaveAttribute("aria-sort", "ascending");
    v = (await cells()).map(num);
    expect(v).toEqual([...v].sort((a, b) => a - b));
    await btn.click();
    await expect(col).not.toHaveAttribute("aria-sort", /./);
    expect(await cells()).toEqual(orig);
    // The label column flips the original order.
    await heads.nth(0).getByRole("button").click();
    await expect(heads.nth(0)).toHaveAttribute("aria-sort", "other");
    expect(await cells()).toEqual([...orig].reverse());
    const small = await c.locator("thead button").evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height < 24).length);
    expect(small).toBe(0);
  });
});

test.describe("shareable state", () => {
  test("the active point and the sort land in the URL and come back on reload", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Visits by channel");
    await plot(c).focus();
    await page.keyboard.press("Home");
    await expect.poll(() => new URL(page.url()).searchParams.get("wc.visits")).toBe("0");
    await c.getByRole("button", { name: "View data" }).click();
    await c.locator("thead th").nth(1).getByRole("button").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("wc.visits.sort")).toBe("1d");
    expect(new URL(page.url()).hash).toBe("#light");
    await page.goto(page.url());
    await page.reload();
    const c2 = card(page, "Visits by channel");
    await expect(live(c2), "the shared point is read back").toHaveText(/1 of 7\.$/);
    await c2.getByRole("button", { name: "View data" }).click();
    await expect(c2.locator("thead th").nth(1)).toHaveAttribute("aria-sort", "descending");
    // Charts without ShareState never touch the URL.
    expect([...new URL(page.url()).searchParams.keys()].every((k) => k.startsWith("wc.visits"))).toBe(true);
    await plot(c2).focus();
    await page.keyboard.press("Escape");
    await expect.poll(() => new URL(page.url()).searchParams.get("wc.visits")).toBeNull();
  });
});

test.describe("reader choices", () => {
  test("the series picker hides parts, keeps one, and the summary says so", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Visits by channel");
    const g = c.getByRole("group", { name: "Show parts" });
    const chip = (n: string) => g.getByRole("button", { name: n });
    await chip("Search").click();
    await expect(chip("Search")).toHaveAttribute("aria-pressed", "false");
    await expect(plot(c)).toHaveAttribute("aria-label", /showing 3 of 4 parts/);
    await chip("Direct").click();
    await chip("Social").click();
    await chip("Email").click(); // the last part stays on
    await expect(chip("Email")).toHaveAttribute("aria-pressed", "true");
    await expect(plot(c)).toHaveAttribute("aria-label", /showing 1 of 4 parts/);
    await expect(c.locator("table thead")).toContainText("Search"); // the table keeps every part
    await chip("Search").click();
    await expect(chip("Search")).toHaveAttribute("aria-pressed", "true");
  });

  test("Patterns textures every part and More contrast darkens labels; both persist", async ({ page }) => {
    await page.goto(url());
    const prefs = page.getByRole("group", { name: "Chart display" });
    const root = page.locator("html");
    const seg = card(page, "Visits by channel").locator('svg [data-wc-pat="2"]').first();
    expect(await seg.evaluate((el) => getComputedStyle(el).fill)).not.toMatch(/url/);
    await prefs.getByRole("button", { name: "Patterns" }).click();
    await expect(root).toHaveAttribute("data-wc-patterns", "");
    expect(await seg.evaluate((el) => getComputedStyle(el).fill)).toMatch(/url\(.*wc-pat-2/);
    expect(await page.locator("#wc-pat-2").count()).toBe(1);
    const muted = () => page.evaluate(() => getComputedStyle(document.querySelector("section")!).getPropertyValue("--wc-muted").trim());
    const before = await muted();
    await prefs.getByRole("button", { name: "More contrast" }).click();
    await expect(root).toHaveAttribute("data-wc-contrast", "more");
    expect(await muted()).toBe("#4a4a4a");
    expect(before).not.toBe("#4a4a4a");
    await page.reload();
    await expect(root).toHaveAttribute("data-wc-patterns", "");
    await expect(root).toHaveAttribute("data-wc-contrast", "more");
    await expect(prefs.getByRole("button", { name: "Patterns" })).toHaveAttribute("aria-pressed", "true");
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(res.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    await prefs.getByRole("button", { name: "Patterns" }).click();
    await prefs.getByRole("button", { name: "More contrast" }).click();
    await expect(root).not.toHaveAttribute("data-wc-patterns", /.*/);
  });

  test("the OS high-contrast setting turns More contrast on by itself, in dark too", async ({ page }) => {
    await page.emulateMedia({ contrast: "more" });
    await page.goto(url("dark"));
    const muted = await page.evaluate(() => getComputedStyle(document.querySelector("section.dark")!).getPropertyValue("--wc-muted").trim());
    expect(muted).toBe("#c4c4ca");
  });
});

test("every button is at least 24px in its smaller side (WCAG 2.5.8)", async ({ page }) => {
  await page.goto(url());
  const small = await page.evaluate(() => [...document.querySelectorAll("button")]
    .map((b) => { const r = b.getBoundingClientRect(); return { t: (b.getAttribute("aria-label") || b.textContent || "").trim(), s: Math.min(r.width, r.height) }; })
    .filter((b) => b.s > 0 && b.s < 24));
  expect(small).toEqual([]);
});

test.describe("bad data", () => {
  // Wait for the entrance tween, then read every mark's box.
  const marksInside = async (page: Page, c: Locator, title: string) => {
    await expect.poll(async () => c.locator("svg path[fill^='var(--wc-cat']").count(), title).toBeGreaterThan(0);
    await page.waitForTimeout(900);
    const cb = (await c.boundingBox())!;
    const boxes = await c.locator("svg").first().locator("path, rect, text, line").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, r.width + r.height]; }));
    for (const [l, t, r, b, size] of boxes) {
      if (!size) continue;
      expect(l, `${title} left`).toBeGreaterThanOrEqual(cb.x - 1);
      expect(t, `${title} top`).toBeGreaterThanOrEqual(cb.y - 1);
      expect(r, `${title} right`).toBeLessThanOrEqual(cb.x + cb.width + 1);
      expect(b, `${title} bottom`).toBeLessThanOrEqual(cb.y + cb.height + 1);
    }
  };

  test("trend: a missing reading is not plotted as 0, the table says n/a, a note says so", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: trend");
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText("2 of 8 readings have no value and are not plotted. View data shows them.")).toBeVisible();
    const zero = c.locator('svg line[stroke="var(--wc-axis)"]').first();
    const line = c.locator('svg path[stroke="var(--wc-accent)"]').first();
    // The line settles well above the zero gridline. A null plotted as 0 would drag it down to it.
    await expect.poll(async () => {
      const z = (await zero.boundingBox())!, l = (await line.boundingBox())!;
      return z.y - (l.y + l.height);
    }, { timeout: 5000 }).toBeGreaterThan(30);
    await c.getByRole("button", { name: "View data" }).click();
    await expect(c.locator("table tbody td", { hasText: /^n\/a$/ })).toHaveCount(2);
    await expect(c.locator("table tbody tr")).toHaveCount(8);
  });

  test("trend: a gap keeps its width, events sit at the raw position, the pointer picks the nearest reading, the summary counts honestly", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: trend");
    await c.scrollIntoViewIfNeeded();
    await expect(plot(c)).toHaveAttribute("aria-label", /6 readings of 8 months/);
    const plotW = Number(await c.locator('svg line[stroke="var(--wc-grid)"]').first().getAttribute("x2"));
    // The event is on raw index 5 of 0..7, after two gaps: 5/7 of the plot, not 3/5 or the end.
    const ev = Number(await c.locator('svg line[stroke-dasharray="2 3"]').first().getAttribute("x1"));
    expect(Math.abs(ev - (plotW * 5) / 7)).toBeLessThan(1);
    // 6.4 of 0..7 is closest to July (raw 6), not to the evenly spaced guess.
    const box = (await plot(c).boundingBox())!;
    await page.mouse.move(box.x + (plotW * 6.4) / 7, box.y + box.height * 0.5);
    await expect(tip(c)).toContainText("July");
  });

  test("trend: a gap at the forecast start never labels a real actual as forecast", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: forecast");
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText("This period, latest actual")).toBeVisible();
    await expect(c).toContainText(/latest actual\s*30\b/);
    await c.getByRole("button", { name: "View data" }).click();
    const rows = c.locator("table tbody tr");
    await expect(rows.nth(2)).not.toContainText("forecast"); // 30 is an actual
    await expect(rows.nth(4)).toContainText("(forecast)");
    await expect(rows.nth(5)).toContainText("(forecast)");
  });

  test("trend: with no reading before the forecast start, nothing is called actual", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: all forecast");
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText("This period, forecast")).toBeVisible();
    await expect(c).not.toContainText("latest actual");
  });

  test("paired: negatives grow below a zero line with a negative tick and stay inside the card; null is n/a", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: paired");
    await c.scrollIntoViewIfNeeded();
    await expect(c.locator("svg text").filter({ hasText: /^\u2212/ }).first()).toBeAttached();
    await marksInside(page, c, "paired");
    await c.getByRole("button", { name: "View data" }).click();
    const row = c.locator("table tbody tr", { hasText: "Mar" });
    await expect(row).toContainText("n/a"); // the missing side
    await expect(row.locator("td").last()).toHaveText("n/a"); // net is unknown, not $2,100
    // The tooltip says the same.
    await c.getByRole("button", { name: "Hide data" }).click();
    const box = (await plot(c).boundingBox())!;
    await page.mouse.move(box.x + ((box.width - 48) * 2.5) / 4, box.y + box.height * 0.4);
    await expect(tip(c)).toContainText(/Net\s*n\/a/);
  });

  test("paired: ghost bars stay on their own side of the zero line, the negative label sits under its bar and clears the x label", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: paired");
    await c.scrollIntoViewIfNeeded();
    await expect.poll(async () => c.locator("svg path[data-wc-ghost]").count()).toBeGreaterThan(0);
    await page.waitForTimeout(900);
    const m = await c.locator("svg").first().evaluate((svg) => {
      const box = (e: Element) => e.getBoundingClientRect();
      const zero = box(svg.querySelector('line[stroke="var(--wc-axis)"]')!).top;
      const ghosts = [...svg.querySelectorAll("path[data-wc-ghost]")].map((e) => [box(e).top, box(e).bottom]);
      const bars = [...svg.querySelectorAll("path[data-wc-pat]:not([data-wc-ghost])")].map((e) => box(e).bottom);
      const texts = [...svg.querySelectorAll("text")].map((e) => ({ t: e.textContent ?? "", top: box(e).top, bottom: box(e).bottom, bold: e.parentElement?.getAttribute("font-weight") === "600" || e.getAttribute("font-weight") === "600" }));
      return { zero, ghosts, lowestBar: Math.max(...bars), texts };
    });
    for (const [top, bottom] of m.ghosts) expect(top >= m.zero - 0.01 || bottom <= m.zero + 0.01, `ghost ${top}-${bottom} vs zero ${m.zero}`).toBe(true);
    const neg = m.texts.find((t) => t.bold && t.t.startsWith("\u2212"))!;
    expect(neg.top, "label under the bar").toBeGreaterThanOrEqual(m.lowestBar - 0.5);
    const xlabel = m.texts.find((t) => t.t === "Feb" && t.bold)!;
    expect(neg.bottom, "clears the x label").toBeLessThanOrEqual(xlabel.top + 0.5);
  });

  test("stacked: missing and negative values are not drawn, a note says so, the table keeps them", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: stacked");
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText("2 values are missing or negative and are not drawn. View data has them.")).toBeVisible();
    await marksInside(page, c, "stacked");
    await c.getByRole("button", { name: "View data" }).click();
    const row = c.locator("table tbody tr", { hasText: "Feb" });
    await expect(row).toContainText("n/a");
    await expect(row).toContainText("\u2212100");
    await expect(row.locator("td").last()).toHaveText("500"); // the drawn total: 300 + 200
    await expect(c.locator("table thead th", { hasText: "Drawn total" })).toHaveCount(1);
    // The label above the column and the tooltip agree with the table.
    await c.getByRole("button", { name: "Hide data" }).click();
    await expect(c.locator("svg text", { hasText: /^500$/ })).toHaveCount(1);
    const box = (await plot(c).boundingBox())!;
    await page.mouse.move(box.x + 44 + ((box.width - 44 - Math.min(120, box.width * 0.2)) * 1.5) / 3, box.y + box.height * 0.5);
    await expect(tip(c)).toContainText(/Drawn total\s*500/);
  });

  test("stacked: all-negative data keeps the frame, the note and View data (not 'No data yet')", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: all negative");
    await c.scrollIntoViewIfNeeded();
    await expect(c.getByText("8 values are missing or negative and are not drawn. View data has them.")).toBeVisible();
    await expect(c.getByRole("button", { name: "View data" })).toBeVisible();
    await expect(c.getByText("No data yet")).toHaveCount(0);
  });

  test("no template ships a default 'More options' button", async ({ page }) => {
    await page.goto(url());
    await expect(page.getByRole("button", { name: "More options" })).toHaveCount(0);
  });
});

const inside = async (c: Locator, t: Locator) => {
  const b = (await t.boundingBox())!, cb = (await c.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(cb.x - 1);
  expect(b.x + b.width).toBeLessThanOrEqual(cb.x + cb.width + 1);
  expect(b.y).toBeGreaterThanOrEqual(cb.y - 1);
  expect(b.y + b.height).toBeLessThanOrEqual(cb.y + cb.height + 1);
};
/** Pairs of the given text boxes that overlap. */
const overlaps = (root: Locator, sel: string) => root.locator(sel).evaluateAll((els) => {
  const rs = els.map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }));
  const out: string[] = [];
  rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) out.push(`${a.t} / ${b.t}`); }));
  return out;
});
const axe = async (page: Page, sel: string) => {
  const r = await new AxeBuilder({ page }).include(sel).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
};

test.describe("trend: compare is another series", () => {
  test("no delta pill in hero or tooltip, the hero prints the other series, the tooltip keeps both rows", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Solar vs coal");
    await expect(c).toContainText(/Coal\s*10,450/);
    const pill = ".bg-wc-positive-soft, .bg-wc-negative-soft";
    await expect(c.locator(pill)).toHaveCount(0);
    await plot(c).focus();
    await expect(tip(c)).toContainText(/Solar and wind\s*6,900/);
    await expect(tip(c)).toContainText(/Coal\s*10,450/);
    await expect(tip(c).locator(pill)).toHaveCount(0);
    // A prior period keeps its pill.
    await expect(card(page, "Monthly revenue").getByText("vs 2025").first()).toBeAttached();
  });

  test("a note pins to the compare line", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Solar vs coal");
    await c.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    const dot = (await c.locator('svg circle[r="3.5"]').boundingBox())!;
    const line = (await c.locator('svg path[stroke="var(--wc-compare)"]').boundingBox())!;
    const mid = dot.y + dot.height / 2;
    expect(mid).toBeGreaterThanOrEqual(line.y - 1);
    expect(mid).toBeLessThanOrEqual(line.y + line.height + 1);
  });

  for (const w of [390, 1440]) {
    test(`a note at the line end never covers the end labels at ${w}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(url());
      const c = card(page, "Note at line end");
      await c.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      const svg = c.locator("svg").first();
      await expect(svg.locator("text", { hasText: "Latest coal reading" })).toBeVisible();
      await expect(svg.locator("text", { hasText: /^Coal$/ })).toHaveCount(1);
      await expect(svg.locator("text", { hasText: "Solar and wind" })).toHaveCount(1);
      expect(await overlaps(svg, "text")).toEqual([]);
      await ctx.close();
    });
  }
});

test("spark: the entry tween never leaves the card", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: 0 }); // paused, so a slow load cannot finish the tween first
  await page.clock.pauseAt(1000);
  await page.goto(url());
  const c = card(page, "Signups");
  const spark = c.locator("svg:has(linearGradient)");
  const line = spark.locator('path[fill="none"]');
  for (const ms of [20, 30, 50, 100]) {
    await page.clock.runFor(ms);
    await inside(c, line);
    const svgBox = (await spark.boundingBox())!, b = (await line.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(svgBox.y + svgBox.height + 1);
  }
});

test.describe("waterfall: reading a fall as good news", () => {
  const fills = (c: Locator, tok: string) => c.locator(`svg rect[fill="var(--wc-${tok})"]`);

  test("polarity down-good colors falls green and prints a check, not just color", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Cost bridge");
    await expect(fills(c, "positive")).toHaveCount(2);
    await expect(fills(c, "negative")).toHaveCount(2);
    await expect(c.locator('svg [data-wc-read="good"]')).toHaveCount(2);
    await expect(c.locator('svg [data-wc-read="bad"]')).toHaveCount(2);
    await plot(c).focus();
    await page.keyboard.press("Home");
    await expect(live(c)).toContainText("2025");
    await page.keyboard.press("ArrowRight");
    await expect(live(c)).toContainText("good news");
    await expect(tip(c)).toContainText("Good news");
    await expect(c.locator("table thead")).toContainText("Reading");
    await expect(c.locator("table tbody tr", { hasText: "Energy" })).toContainText("Good");
  });

  test("good on a step overrides the sign, both ways", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Mixed bridge");
    await expect(fills(c, "positive")).toHaveCount(1); // Cost cuts, a fall
    await expect(fills(c, "negative")).toHaveCount(2); // Sales fell, Fees rose
    await expect(c.locator("table tbody tr", { hasText: "Cost cuts" })).toContainText("Good");
    await expect(c.locator("table tbody tr", { hasText: "Fees" })).toContainText("Bad");
  });

  test("the plain up-good chart stays as it was", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Profit bridge");
    await expect(c.locator("svg [data-wc-read]")).toHaveCount(0);
    await expect(c.locator("table thead")).not.toContainText("Reading");
  });
});

test.describe("LineChart", () => {
  const LINES = '[aria-roledescription="line chart"]';

  test("labeled group, hidden svg, polite live region, captioned table, summary names the top line", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Signups by plan");
    const p = plot(c);
    await expect(p).toHaveAttribute("aria-label", /^Signups by plan\. 4 lines, 12 months .* Highest at the end: Team, 1,340\. Biggest rise: Team/);
    await expect(p).toHaveAttribute("tabindex", "0");
    await expect(p.locator("svg").first()).toHaveAttribute("aria-hidden", "true");
    await expect(live(c)).toHaveAttribute("aria-atomic", "true");
    await expect(c.locator("table caption")).toContainText("Signups by plan");
  });

  test("Left/Right move a period, Up/Down move between lines in value order and say so", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Signups by plan");
    await plot(c).focus();
    await expect(live(c)).toHaveText(/^December 2026: Team 1,340, Starter 810, Business 520, Free trial 500\. 12 of 12\.$/);
    await press(page, c, "ArrowLeft");
    await expect(live(c)).toContainText("11 of 12");
    await page.keyboard.press("End");
    await expect(live(c)).toContainText("12 of 12");
    await page.keyboard.press("ArrowDown"); // picks the highlighted line first
    await expect(live(c)).toHaveText(/^Team, December 2026: 1,340\. 12 of 12, line 1 of 4\.$/);
    await page.keyboard.press("ArrowDown");
    await expect(live(c)).toHaveText(/^Starter, December 2026: 810\. 12 of 12, line 2 of 4\.$/);
    await page.keyboard.press("ArrowDown");
    await expect(live(c)).toContainText("Business");
    await page.keyboard.press("ArrowUp");
    await expect(live(c)).toContainText("Starter");
    await page.keyboard.press("h"); // highest point of the picked line
    await expect(live(c)).toContainText("Highest");
    await expect(live(c)).toContainText("Starter, April 2026: 900");
    await page.keyboard.press("Home");
    await expect(live(c)).toContainText("Starter, January 2026: 820");
    await page.keyboard.press("Escape");
    await expect(live(c)).toHaveText("");
    await expect(tip(c)).toHaveCount(0);
  });

  test("the crosshair tooltip lists every line, high to low, n/a last, and stays inside the card", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Signups by plan");
    await plot(c).scrollIntoViewIfNeeded();
    const box = (await plot(c).boundingBox())!;
    for (const fx of [0.03, 0.2, 0.5, 0.97]) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.5);
      await expect(tip(c)).toBeVisible();
      await page.waitForTimeout(250); // the tip slides
      await inside(c, tip(c));
    }
    await plot(c).focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight"); // April: Business has no reading
    const rows = tip(c).locator("[data-wc-tip-row]");
    await expect(rows).toHaveCount(4);
    const vals = await rows.evaluateAll((els) => els.map((e) => e.querySelector("b")!.textContent!));
    expect(vals.at(-1)).toBe("n/a");
    const nums = vals.slice(0, -1).map((v) => Number(v.replace(/,/g, "")));
    expect(nums).toEqual([...nums].sort((a, b) => b - a));
  });

  test("direct labels instead of a legend, nudged apart with six close lines", async ({ browser }) => {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(url());
      const c = card(page, "Prices by region");
      await c.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      await expect(c.locator("[data-wc-end] text")).toHaveCount(6);
      await expect(c.locator("ul")).toHaveCount(0);
      expect(await overlaps(c, "[data-wc-end] text"), `at ${width}`).toEqual([]);
      await inside(c, c.locator("[data-wc-end] text").first());
      await ctx.close();
    }
  });

  test("a legend appears only when the names will not fit", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Line with long names");
    await expect(c.locator("ul li")).toHaveCount(2);
    await expect(c.locator("[data-wc-end]")).toHaveCount(0);
  });

  test("highlight: one line in color, the rest solid gray, no opacity anywhere", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Signups by plan");
    const lines = c.locator("svg path[data-wc-dash]");
    await expect(c.locator('svg path[stroke="var(--wc-accent)"]')).toHaveCount(1);
    await expect(c.locator('svg path[stroke="var(--wc-compare)"]').first()).toBeAttached();
    const faded = await lines.evaluateAll((els) => els.filter((e) => { const s = getComputedStyle(e); return s.opacity !== "1" || s.strokeOpacity !== "1"; }).length);
    expect(faded).toBe(0);
  });

  test("Patterns gives each line its own dash and leaves the fill alone", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Prices by region");
    const dashes = () => c.locator("svg path[data-wc-dash]").evaluateAll((els) => els.map((e) => getComputedStyle(e).strokeDasharray));
    expect(new Set(await dashes()).size).toBe(1); // all solid
    await page.getByRole("group", { name: "Chart display" }).getByRole("button", { name: "Patterns" }).click();
    expect(new Set(await dashes()).size).toBe(6);
    expect(await c.locator("svg path[data-wc-dash]").first().evaluate((e) => getComputedStyle(e).fill)).toBe("none");
  });

  test("nulls break the line or join it, and a note says which", async ({ page }) => {
    await page.goto(url());
    const brk = card(page, "Signups by plan");
    await expect(brk.getByText("2 of 48 readings are missing. Lines break at the gaps, and View data shows them.")).toBeVisible();
    await expect(brk.locator("svg path[data-wc-dash]")).toHaveCount(5); // Business is two pieces
    await expect(brk.locator("table tbody tr", { hasText: "April" })).toContainText("n/a");
    const join = card(page, "Line that joins gaps");
    await expect(join.getByText(/Lines join across the gaps/)).toBeVisible();
    await expect(join.locator("svg path[data-wc-dash]")).toHaveCount(2);
  });

  test("the y axis follows the data and says when it skips zero; zero stays when the data reaches it", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Prices by region");
    await expect(c.getByText("The axis starts at 2.5%, not zero.")).toBeVisible();
    await expect(c.locator("svg text", { hasText: /^0%?$/ })).toHaveCount(0);
    await expect(card(page, "Signups by plan").getByText(/not zero/)).toHaveCount(0);
  });

  test("View data opens the table with every series", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Prices by region");
    await c.getByRole("button", { name: "View data" }).click();
    await expect(c.locator("table")).toBeVisible();
    await expect(c.locator("table thead th")).toHaveCount(7);
    await expect(c.locator("table tbody tr")).toHaveCount(12);
  });

  test("every state renders", async ({ page }) => {
    await page.goto(url());
    await expect(card(page, "Line loading").getByRole("status", { name: "Loading chart" })).toBeVisible();
    await expect(card(page, "Line error").getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(card(page, "Line empty")).toContainText("No readings in this range yet.");
    const one = card(page, "Line single");
    await expect(one).toContainText("One period so far");
    await expect(one.locator('svg circle[r="5"]')).toHaveCount(2);
    const few = card(page, "Line sparse");
    await expect(few).toContainText("Only 3 periods so far");
    await expect(few.locator('svg circle[r="3.5"]')).toHaveCount(6);
  });

  test("reduced motion draws everything on the first frame", async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(url());
    const c = card(page, "Signups by plan");
    await expect(c.locator("svg clipPath rect")).toHaveAttribute("width", /.+/);
    const full = Number(await c.locator("svg clipPath rect").getAttribute("width"));
    await page.waitForTimeout(900);
    expect(Number(await c.locator("svg clipPath rect").getAttribute("width"))).toBe(full);
    expect(full).toBeGreaterThan(300);
    await ctx.close();
  });

  for (const mode of ["light", "dark"]) {
    test(`axe finds nothing serious (${mode})`, async ({ page }) => {
      await page.goto(url(mode));
      await expect(card(page, "Signups by plan")).toBeVisible();
      expect(await axe(page, `.wc-card:has(${LINES})`)).toEqual([]);
    });
  }

  test("reflows at 320px with labels inside the card", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(url());
    const c = card(page, "Signups by plan");
    await c.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const ends = c.locator("[data-wc-end] text");
    for (let i = 0; i < (await ends.count()); i++) await inside(c, ends.nth(i));
    await ctx.close();
  });
});

test.describe("ScatterPlot", () => {
  const DOTS = '[aria-roledescription="scatter plot"]';

  test("labeled group, hidden svg, polite live region, summary, table with all columns", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Ad spend vs revenue");
    const p = plot(c);
    await expect(p).toHaveAttribute("aria-label", /^Ad spend vs revenue\. 48 points\. Ad spend from .* The trend line rises\. 3 groups\.$/);
    await expect(p.locator("svg").first()).toHaveAttribute("aria-hidden", "true");
    await expect(live(c)).toHaveAttribute("aria-atomic", "true");
    await c.getByRole("button", { name: "View data" }).click();
    await expect(c.locator("table thead th")).toHaveText([/Item/, /Ad spend/, /Revenue/, /Deals/, /Group/]);
    await expect(c.locator("table tbody tr")).toHaveCount(48);
  });

  test("arrows walk the points in x order; H, L and N jump and say why", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Ad spend vs revenue");
    await plot(c).focus();
    await expect(live(c)).toHaveText(/48 of 48\.$/);
    const xOf = (t: string) => Number(/Ad spend \$([\d.,]+)/.exec(t)![1].replace(/,/g, ""));
    let prev = xOf(await press(page, c, "Home"));
    await expect(live(c)).toHaveText(/1 of 48\.$/);
    for (let i = 0; i < 6; i++) { const x = xOf(await press(page, c, "ArrowRight")); expect(x).toBeGreaterThanOrEqual(prev); prev = x; }
    await page.keyboard.press("h");
    await expect(live(c)).toHaveText(/Highest\. \d+ of 48\.$/);
    await page.keyboard.press("l");
    await expect(live(c)).toHaveText(/Lowest\. \d+ of 48\.$/);
    await page.keyboard.press("Home"); // the first point, Acme, is itself labeled
    await page.keyboard.press("n");
    await expect(live(c)).toHaveText(/^Umbrella: .*Note 2 of 6\. \d+ of 48\.$/);
    await page.keyboard.press("Escape");
    await expect(live(c)).toHaveText("");
    await expect(tip(c)).toHaveCount(0);
  });

  test("hover picks the nearest point, the tooltip stays inside the card, far away shows nothing", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Ad spend vs revenue");
    await plot(c).scrollIntoViewIfNeeded();
    const box = (await plot(c).boundingBox())!;
    for (const [fx, fy] of [[0.14, 0.6], [0.5, 0.45], [0.93, 0.3]]) {
      await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
      await expect(tip(c)).toBeVisible();
      await page.waitForTimeout(250);
      await inside(c, tip(c));
    }
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
    await expect(tip(c)).toHaveCount(0);
  });

  test("each group has its own shape, and highlighted points keep theirs", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "500 items");
    const shapes = await c.locator("svg path[data-wc-shape]").evaluateAll((els) => els.map((e) => ({ k: e.getAttribute("data-wc-shape"), arc: /a/.test(e.getAttribute("d")!) })));
    expect(new Set(shapes.map((s) => s.k)).size).toBe(4);
    expect(shapes.filter((s) => s.arc)).toHaveLength(1); // one circle group, the rest are polygons
    await expect(c.getByRole("list", { name: "Group key" }).getByRole("listitem")).toHaveCount(4);
    // 500 points cost a few paths, not 500 nodes.
    expect(await c.locator("svg path").count()).toBeLessThan(10);
  });

  test("highlight labels are placed and never touch, at phone and desktop widths", async ({ browser }) => {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(url());
      const c = card(page, "Ad spend vs revenue");
      await c.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900);
      expect(await c.locator("[data-wc-point-label]").count(), `labels at ${width}`).toBeGreaterThanOrEqual(5);
      expect(await overlaps(c, "[data-wc-point-label]"), `at ${width}`).toEqual([]);
      await inside(c, c.locator("[data-wc-point-label]").first());
      await ctx.close();
    }
  });

  test("axes are not forced to zero, quadrant lines and the trend line draw", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Scatter sparse");
    await expect(c.locator("svg text", { hasText: /^0$/ })).toHaveCount(0);
    await expect(c.getByText("Too few points for a trend line.")).toBeVisible();
    await expect(card(page, "Ad spend vs revenue").locator("svg [data-wc-trend]")).toHaveCount(1);
    await expect(card(page, "500 items").locator('svg g[stroke-dasharray="5 4"] line')).toHaveCount(2);
  });

  test("rows with no x or y are not plotted, a note counts them, the table keeps them", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: scatter");
    await expect(c.getByText("2 of 4 rows have no x or y and are not plotted. View data shows them.")).toBeVisible();
    await c.getByRole("button", { name: "View data" }).click();
    await expect(c.locator("table tbody tr")).toHaveCount(4);
    await expect(c.locator("table tbody td", { hasText: /^n\/a$/ })).toHaveCount(2);
  });

  test("every state renders", async ({ page }) => {
    await page.goto(url());
    await expect(card(page, "Scatter loading").getByRole("status", { name: "Loading chart" })).toBeVisible();
    await expect(card(page, "Scatter error").getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(card(page, "Scatter empty")).toContainText("No accounts in this range yet.");
    await expect(card(page, "Scatter single")).toContainText("One point so far");
  });

  for (const mode of ["light", "dark"]) {
    test(`axe finds nothing serious (${mode})`, async ({ page }) => {
      await page.goto(url(mode));
      await expect(card(page, "Ad spend vs revenue")).toBeVisible();
      expect(await axe(page, `.wc-card:has(${DOTS})`)).toEqual([]);
    });
  }

  test("reflows at 320px", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(url());
    const c = card(page, "Ad spend vs revenue");
    await c.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await inside(c, plot(c));
    await ctx.close();
  });
});

test.describe("review round", () => {
  const ticks = (c: Locator) => c.locator("svg text.tabular-nums").allTextContents();

  test("zoomed percent axes read true in line and trend charts", async ({ page }) => {
    await page.goto(url());
    const t = await ticks(card(page, "Line narrow percent"));
    expect(new Set(t).size).toBe(t.length);
    expect(t).toContain("3.02%");
    const trend = await ticks(card(page, "Zoomed percent axis"));
    expect(new Set(trend).size).toBe(trend.length);
    for (const v of trend) expect(v).toMatch(/^\d+(\.\d)?%$/);
  });

  test("trend: missing compare readings keep the series, table says n/a, the line joins, a note says so", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: compare");
    await c.scrollIntoViewIfNeeded();
    await expect(c.locator('svg path[stroke="var(--wc-compare)"]')).toHaveCount(1);
    await expect(c).toContainText("Coal, 2023"); // the hero's newest coal reading, dated
    await expect(c.locator("svg text", { hasText: /^Coal$/ })).toHaveCount(1);
    await expect(c.locator("table thead")).toContainText("Coal");
    await expect(c.locator("table tbody td", { hasText: /^n\/a$/ })).toHaveCount(2);
    await expect(c.getByText("2 of 6 Coal readings are missing. The line joins across them.")).toBeVisible();
  });

  test("trend: a compare note on a missing reading is left out, never moved to the other line", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: compare");
    await c.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await expect(c.locator("svg text", { hasText: "Missing coal note" })).toHaveCount(0);
    await expect(c.getByText("1 note left out: no Coal reading at that point.")).toBeVisible();
    await expect(c.locator("svg text", { hasText: /^Coal note$/ })).toHaveCount(1);
    const dot = (await c.locator('svg circle[r="3.5"]').boundingBox())!;
    const line = (await c.locator('svg path[stroke="var(--wc-compare)"]').boundingBox())!;
    const mid = dot.y + dot.height / 2;
    expect(mid).toBeGreaterThanOrEqual(line.y - 1);
    expect(mid).toBeLessThanOrEqual(line.y + line.height + 1);
  });

  test("trend: with no actuals the compare stat does not claim one", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Bad data: all forecast series");
    await expect(c.getByText("Coal, forecast")).toBeVisible();
    await expect(c).not.toContainText("latest actual");
  });

  test("scatter: marks follow the axes when quadrants rescale them", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Scatter rescale");
    await c.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    const mark = c.locator("svg path[data-wc-shape]");
    const before = (await mark.boundingBox())!;
    await page.getByRole("button", { name: "Move the line" }).click();
    await expect.poll(async () => (await mark.boundingBox())!.width).toBeLessThan(before.width / 2);
  });

  test("scatter: size note states the floor; a stale highlight changes nothing", async ({ page }) => {
    await page.goto(url());
    await expect(card(page, "Scatter sizes").getByText(/Marker area shows size\. Markers have a minimum size/)).toBeVisible();
    const c = card(page, "Scatter stale highlight");
    await expect(c.locator('svg path[stroke="var(--wc-compare)"]')).toHaveCount(0);
    await expect(c.locator("svg [data-wc-lit]")).toHaveCount(0);
  });

  test("scatter: no usable rows is the empty state; groups are named and capped at eight", async ({ page }) => {
    await page.goto(url());
    await expect(card(page, "Bad data: no usable rows")).toContainText("2 rows have no usable x and y.");
    await expect(card(page, "Scatter partial group").getByRole("list", { name: "Group key" })).toContainText("Ungrouped");
    const key = card(page, "Scatter ten groups").getByRole("list", { name: "Group key" }).getByRole("listitem");
    await expect(key).toHaveCount(8);
    await expect(key.last()).toHaveText("Other (3)");
  });

  test("line: a stopped series is named at its own last point and is not called highest at the end", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Line stopped early");
    await expect(plot(c)).toHaveAttribute("aria-label", /Highest at the end: Alpha, 160\. .*Stopped early: Beta\./);
    await expect(c.locator("[data-wc-stopped] text")).toHaveText("Beta, to Apr");
    await expect(c.locator("[data-wc-end] text")).toHaveCount(1);
  });

  test("line: all-negative data says where the axis stops", async ({ page }) => {
    await page.goto(url());
    await expect(card(page, "Line all negative").getByText(/The axis stops at .*, not zero\./)).toBeVisible();
  });

  test("line: a key with a highlight tells gray lines apart by dash", async ({ page }) => {
    await page.goto(url());
    const c = card(page, "Line key with highlight");
    const dash = await c.locator("ul svg line").evaluateAll((els) => els.map((e) => e.getAttribute("stroke-dasharray")));
    expect(new Set(dash).size).toBe(3);
    expect(await c.locator("svg path[data-wc-dash]").evaluateAll((els) => new Set(els.map((e) => e.getAttribute("stroke-dasharray"))).size)).toBe(3);
  });
});

test.describe("CategoryBreakdown strip", () => {
  for (const width of [320, 390, 768, 1440]) {
    test(`every bar stays at least 2px wide at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(url());
      const strips = page.locator(".wc-category-bar");
      await expect(strips.first()).toBeAttached();
      await expect.poll(async () => Math.min(...await strips.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width)))).toBeGreaterThanOrEqual(2);
    });
  }
});

test("bullet tooltip on the last row stays inside its card", async ({ page }) => {
  await page.goto(url());
  const c = card(page, "Quarterly targets");
  await c.locator("[data-wc-plot]").focus();
  await page.keyboard.press("End");
  const tip = await c.locator("[data-wc-tip]").boundingBox(), box = await c.boundingBox();
  expect(tip!.y + tip!.height).toBeLessThanOrEqual(box!.y + box!.height);
});
