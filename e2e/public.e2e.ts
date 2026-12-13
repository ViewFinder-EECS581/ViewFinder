import { expect, test, type Page } from "@playwright/test";
import { dismissOnboarding, openList } from "./helpers";

const isViewpointsQuery = (url: string) => /\/rest\/v1\/viewpoints\?/.test(url);

function visibleButton(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true }).locator("visible=true").first();
}

test.describe("map page (public)", () => {
  test("req 9/1/2/11: loads without login, no console errors, usable within 5s, list from database", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()));
    page.on("pageerror", (err) => errors.push(err.message));
    const dbResponse = page.waitForResponse((r) => isViewpointsQuery(r.url()) && r.request().method() === "GET");
    const started = Date.now();
    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas")).toBeVisible({ timeout: 5_000 });
    await page.getByRole("button", { name: "Explore the map" }).click({ timeout: 5_000 });
    await expect(page.getByLabel("Search places")).toBeEditable({ timeout: 5_000 });
    expect(Date.now() - started).toBeLessThan(5_000);

    const rows = (await (await dbResponse).json()) as { id: string; title: string }[];
    expect(rows.length).toBeGreaterThan(0);
    await openList(page);
    await expect(page.locator(".place-list [role=status]")).toHaveText(
      `${rows.length} ${rows.length === 1 ? "place" : "places"} shown`,
    );
    const listTitles = await page.locator(".place-row strong").allTextContents();
    expect(listTitles.sort()).toEqual(rows.map((r) => r.title).sort());

    const first = page.locator(".place-row").first();
    await expect(first.locator("img.place-thumb, .place-thumb img, img").first()).toBeVisible();
    const spans = first.locator(".place-row-copy > span");
    await expect(spans.nth(0)).not.toBeEmpty();
    await expect(first.locator(".place-excerpt")).not.toBeEmpty();
    await expect(spans.last()).toHaveText(/^(\d\.\d \(\d+\)|No ratings yet)$/);

    await page.waitForTimeout(1500);
    expect(errors, `console errors on first load: ${errors.join(" | ")}`).toEqual([]);
  });

  test("req 11: 'Could not load viewpoints' with retry, and 'No viewpoints yet' empty state", async ({ page }) => {
    await dismissOnboarding(page);
    let fail = true;
    await page.route((url) => isViewpointsQuery(url.href), (route) =>
      fail ? route.abort() : route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
    );
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Places list" });
    if (await toggle.isVisible()) await toggle.click();
    await expect(page.getByText("Could not load viewpoints")).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("No viewpoints yet")).toBeVisible();
  });

  test("req 8/24: search filters by name, area and description", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    const total = await page.locator(".place-row").count();
    const first = page.locator(".place-row").first();
    const name = (await first.locator("strong").textContent())!.trim();
    const area = (await first.locator(".place-row-copy > span").first().textContent())!.split(" · ")[0].trim();
    const excerpt = (await first.locator(".place-excerpt").textContent())!.trim();
    const search = page.getByLabel("Search places");

    await search.fill(name);
    await openList(page);
    await expect(page.locator(".place-row strong", { hasText: name }).first()).toBeVisible();
    for (const row of await page.locator(".place-row").allTextContents()) {
      expect(row.toLowerCase()).toContain(name.toLowerCase());
    }

    await search.fill(area);
    await openList(page);
    expect(await page.locator(".place-row").count()).toBeGreaterThan(0);

    const word = excerpt.split(/\s+/).find((w) => w.length > 5) ?? excerpt.slice(0, 6);
    await search.fill(word);
    await openList(page);
    expect(await page.locator(".place-row").count()).toBeGreaterThan(0);

    await search.fill("zzqqxx-no-such-place");
    const toggle = page.getByRole("button", { name: "Places list" });
    if (await toggle.isVisible() && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.getByText("No places match that search.")).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.locator(".place-row")).toHaveCount(total);
  });

  test("req 19/20: checkbox filters, count badge, Clear filters, empty text", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    const total = await page.locator(".place-row").count();
    const toggle = page.getByRole("button", { name: "Places list" });
    const onPhone = await toggle.isVisible();
    await visibleButton(page, "Filters").click();
    const popover = page.locator(".filter-popover");
    await expect(popover.locator("legend")).toHaveText(["Water bodies", "Terrain", "Lighting & astronomy"]);

    await popover.getByLabel("Lake").check();
    await expect(page.locator(".filter-badge")).toContainText("1");
    await popover.getByLabel("Sunset").check();
    await expect(page.locator(".filter-badge")).toContainText("2");
    for (const box of await popover.locator("input[type=checkbox]").all()) await box.check();
    await expect(page.locator(".filter-badge")).toContainText("21");
    if (onPhone && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.locator(".empty-search p")).toHaveText("No viewpoints match the selected categories.");
    await expect(page.locator(".place-row")).toHaveCount(0);

    if (!(await popover.isVisible())) await visibleButton(page, "Filters").click();
    await popover.getByRole("button", { name: "Clear filters" }).click();
    await expect(page.locator(".filter-badge")).toHaveCount(0);
    if (onPhone && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(page.locator(".place-row")).toHaveCount(total);
  });

  test("req 4/5/13: summary card, Distance unavailable when denied, View details, close deselects", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    const row = page.locator(".place-row").first();
    const name = (await row.locator("strong").textContent())!.trim();
    await row.click();
    const card = page.locator(".selected-card");
    await expect(card).toBeVisible();
    await expect(card.locator("h2")).toHaveText(name);
    await expect(card).toContainText("Distance unavailable");
    const details = card.getByRole("link", { name: "View details" });
    await expect(details).toHaveAttribute("href", /^\/viewpoints\/[0-9a-f-]{36}$/);

    await card.getByRole("button", { name: "Close" }).click();
    await expect(card).toHaveCount(0);
    await openList(page);
    await expect(page.locator(".place-row[aria-pressed=true]")).toHaveCount(0);

    await page.locator(".place-row").first().click();
    const href = await details.getAttribute("href");
    await details.click();
    await expect(page).toHaveURL(href!);
    await expect(page.locator("#viewpoint-title")).toHaveText(name);
  });

  test("req 5: summary card shows image, neighborhood and short description", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    const row = page.locator(".place-row").first();
    const area = (await row.locator(".place-row-copy > span").first().textContent())!.trim();
    const excerpt = (await row.locator(".place-excerpt").textContent())!.trim();
    await row.click();
    const card = page.locator(".selected-card");
    await expect(card).toBeVisible();
    expect(await card.locator("img").count(), "summary card has no <img>").toBeGreaterThan(0);
    await expect(card).toContainText(area);
    await expect(card).toContainText(excerpt.slice(0, 20));
  });

  test.describe("with geolocation granted", () => {
    test.use({
      permissions: ["geolocation", "clipboard-read", "clipboard-write"],
      geolocation: { latitude: 38.9543, longitude: -95.2558 },
    });

    test("req 13/18/35/26/37: distance on card, Near Me, sort by distance, directions, share link", async ({ page }) => {
      await dismissOnboarding(page);
      await page.goto("/");
      await openList(page);
      await page.locator(".place-row").first().click();
      const card = page.locator(".selected-card");
      await expect(card).toContainText(/(\d+\.\d|<0\.1) mi away/);

      const dir = card.getByRole("link", { name: /Get directions to/ });
      await expect(dir).toHaveAttribute("target", "_blank");
      await expect(dir).toHaveAttribute("href", /google\.com\/maps\/dir\/.*destination=-?\d+\.\d+%2C-?\d+\.\d+/);

      await card.getByRole("button", { name: /Share link to/ }).click();
      await expect(card.locator(".share-status")).toHaveText("Link copied");
      const href = await card.getByRole("link", { name: "View details" }).getAttribute("href");
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      expect(clip).toContain(href!);

      await visibleButton(page, "Near Me").click();
      await page.getByRole("button", { name: "Use my location" }).click();
      await expect(page.locator(".near-me-summary [role=status]")).toHaveText(/\d+ places? within \d+ miles/);
      await expect(page.getByRole("img", { name: "You are here" })).toBeVisible();
      const showList = page.getByRole("button", { name: "Show list" });
      if (await showList.isVisible()) await showList.click();
      await expect(page.locator(".panel-heading h1")).toHaveText(/Within \d+ miles/);
      await expect(page.locator(".viewpoint-sort select")).toHaveValue("distance");
      const distances = (await page.locator(".place-row-copy > span:first-of-type").allTextContents())
        .map((t) => t.match(/(<?)(\d+\.\d) mi/))
        .filter(Boolean)
        .map((m) => (m![1] ? 0 : Number(m![2])));
      expect(distances.length).toBeGreaterThan(0);
      expect([...distances].sort((a, b) => a - b)).toEqual(distances);
    });
  });

  test("req 18: Near Me denied shows permission message and keeps the view", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    await visibleButton(page, "Near Me").click();
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByText(/Location permission is required/)).toBeVisible();
    await expect(page.getByRole("img", { name: "You are here" })).toHaveCount(0);
  });

  test("req 35/25: sort by average rating orders the list", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    const select = page.locator(".viewpoint-sort select");
    await expect(select.locator("option[value=distance]")).toBeDisabled();
    await select.selectOption("rating");
    const ratings = (await page.locator(".place-row-copy > span:last-child").allTextContents()).map((t) =>
      t === "No ratings yet" ? -1 : Number(t.split(" ")[0]),
    );
    expect([...ratings].sort((a, b) => b - a)).toEqual(ratings);
    await select.selectOption("newest");
    await expect(select).toHaveValue("newest");
  });

  test("req 36: basemap toggle", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Satellite view" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(1500);
    await expect(page.locator(".basemap-notice")).toHaveText("");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  test("req 1: map pans and zooms (drag, wheel, zoom buttons)", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    const box = (await page.locator(".maplibregl-canvas").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -400);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    await page.getByRole("button", { name: "Zoom in" }).click({ timeout: 5_000 });
    await page.getByRole("button", { name: "Zoom out" }).click({ timeout: 5_000 });
  });

  test("req 32: onboarding modal for first-time visitors, dismissed and remembered", async ({ page }) => {
    await page.goto("/");
    const dialog = page.getByRole("dialog", { name: "Find a place worth slowing down for." });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Explore the map");
    await expect(dialog).toContainText("Search and filter");
    await expect(dialog).toContainText("Share a viewpoint");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test("req 14/22/26/37: detail page shows photo, coordinates, description, directions and share", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    await page.locator(".place-row").first().click();
    await page.locator(".selected-card").getByRole("link", { name: "View details" }).click();
    await expect(page.locator("#viewpoint-title")).toBeVisible();
    const photo = page.locator(".detail-layout img").first();
    await expect(photo).toBeVisible();
    expect(await photo.getAttribute("alt")).toBeTruthy();
    await expect(page.locator(".detail-location")).toContainText(/-?\d+\.\d+.*-?\d+\.\d+/);
    await expect(page.getByRole("link", { name: /Get directions/ })).toHaveAttribute("href", /maps/);
    await expect(page.getByRole("button", { name: /Share link to/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reviews" })).toBeVisible();
  });

  test("req 40: friendly not-found pages", async ({ page }) => {
    await page.goto("/viewpoints/00000000-0000-0000-0000-000000000000");
    await expect(page.getByText("We couldn't find that viewpoint.")).toBeVisible();
    const res = await page.goto("/no-such-page-e2e");
    expect(res?.status()).toBe(404);
    await expect(page.getByText("404 · Not found")).toBeVisible();
  });

  test("req 7/31: keyboard reaches search, filters and list rows; Enter selects a row; reduced motion", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "keyboard checks run at desktop width");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await dismissOnboarding(page);
    await page.goto("/");
    await openList(page);
    await page.locator("body").focus();
    const reached = new Set<string>();
    let rowFocused = false;
    for (let i = 0; i < 40 && !rowFocused; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const s = getComputedStyle(el);
        return {
          label: el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30) ?? "",
          row: el.classList.contains("place-row"),
          outlined: (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none",
        };
      });
      reached.add(info.label);
      if (info.row) {
        rowFocused = true;
        expect(info.outlined, "focused list row has no visible focus indicator").toBe(true);
      }
    }
    expect([...reached]).toContain("Search places");
    expect([...reached].some((l) => l.startsWith("Filters"))).toBe(true);
    expect(rowFocused).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator(".place-row[aria-pressed=true]")).toHaveCount(1);
    await expect(page.locator(".selected-card")).toBeVisible();

    const duration = await page.locator(".place-row").first().evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(duration.split(",").every((d) => parseFloat(d) < 0.01)).toBe(true);
  });
});
