import { expect, test, type Page } from "@playwright/test";
import { dismissOnboarding, login, openMenu } from "./helpers";

async function measure(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" &&
        !el.closest("[inert], [aria-hidden=true]");
    };
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""}` +
      `"${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 25)}"`;
    const small: string[] = [];
    for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button]")) {
      if (!visible(el)) continue;
      if (el instanceof HTMLInputElement && (el.type === "file" || el.type === "checkbox")) {
        const label = el.closest("label") ?? (el.id && document.querySelector(`label[for="${el.id}"]`));
        if (label && visible(label)) {
          const r = label.getBoundingClientRect();
          if (r.width < 44 || r.height < 44) small.push(`${describe(label)} ${Math.round(r.width)}x${Math.round(r.height)}`);
          continue;
        }
      }
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) small.push(`${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const tinyText: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!el || seen.has(el) || !node.textContent?.trim() || !visible(el)) continue;
      if (el.closest(".sr-only, .maplibregl-ctrl-attrib, .eyebrow, .profile-avatar, svg, script, style")) continue;
      seen.add(el);
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) tinyText.push(`${describe(el)} ${size}px`);
    }
    for (const el of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, select")) {
      if (!visible(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) tinyText.push(`${describe(el)} value ${size}px`);
    }
    return { small, tinyText };
  });
}

async function check(page: Page, screen: string, issues: string[]) {
  const { small, tinyText } = await measure(page);
  if (small.length) issues.push(`${screen}: targets <44px: ${small.join("; ")}`);
  if (tinyText.length) issues.push(`${screen}: text <16px: ${tinyText.join("; ")}`);
}

test.describe("phone width (req 3/10)", () => {
  test("menu reaches Filters, Upload, Near Me, Sign in; signed in shows Saved and Sign out", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await expect(page.locator(".topbar-actions")).toBeHidden();
    await openMenu(page);
    const actions = page.locator(".topbar-actions");
    await expect(actions.getByRole("link", { name: "Upload" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Near Me" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Filters" })).toBeVisible();
    await expect(actions.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    await actions.getByRole("button", { name: "Filters" }).click();
    await expect(page.locator(".filter-popover")).toBeVisible();

    await login(page, "user");
    await openMenu(page);
    await expect(actions.getByRole("link", { name: "Saved" })).toBeVisible();
    await expect(actions.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("filter popover can be dismissed on a phone", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/");
    await openMenu(page);
    await page.locator(".topbar-actions").getByRole("button", { name: "Filters" }).click();
    const popover = page.locator(".filter-popover");
    await expect(popover).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Places list" }).click();
    await expect(popover, "no visible way to close the filter popover at 375px").toBeHidden({ timeout: 3_000 });
  });

  test("touch targets >=44px and text >=16px on main screens", async ({ page, browser }) => {
    const issues: string[] = [];
    await dismissOnboarding(page);
    await page.goto("/login");
    await expect(page.locator('input[name="email"]')).toBeVisible();
    await check(page, "/login", issues);

    await page.goto("/");
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();
    await check(page, "/ (map)", issues);
    await openMenu(page);
    await expect(page.locator(".place-row").first()).toBeVisible();
    await check(page, "/ (menu + list open)", issues);
    await page.locator(".topbar-actions").getByRole("button", { name: "Filters" }).click();
    await check(page, "/ (filters)", issues);
    await page.reload();
    await openMenu(page);
    await page.locator(".place-row").first().click();
    await expect(page.locator(".selected-card")).toBeVisible();
    await check(page, "/ (summary card)", issues);
    const href = await page.locator(".selected-card").getByRole("link", { name: "View details" }).getAttribute("href");

    await page.goto(href!);
    await expect(page.locator("#viewpoint-title")).toBeVisible();
    await page.waitForTimeout(1000);
    await check(page, "detail", issues);

    await login(page, "user", "/upload");
    await expect(page.getByRole("heading", { name: "Add your viewpoint" })).toBeVisible();
    await check(page, "/upload", issues);
    await page.goto("/profile");
    await expect(page.locator('input[name="display_name"]')).toBeVisible();
    await check(page, "/profile", issues);
    await page.goto("/saved");
    await expect(page.getByRole("heading", { name: "Saved views" })).toBeVisible();
    await page.waitForTimeout(1000);
    await check(page, "/saved", issues);

    const fresh = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, baseURL: "http://localhost:3000" });
    const first = await fresh.newPage();
    await first.goto("/");
    await expect(first.getByRole("dialog")).toBeVisible();
    await check(first, "/ (onboarding modal)", issues);
    await fresh.close();

    expect(issues, issues.join("\n")).toEqual([]);
  });
});
