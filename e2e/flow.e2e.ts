import { expect, test, type Browser, type Page } from "@playwright/test";
import { dismissOnboarding, jpeg, login, png } from "./helpers";

test.describe.configure({ mode: "serial" });

const stamp = Date.now().toString(36);
const titleA = `E2E Lookout ${stamp}`;
const titleB = `E2E Reported ${stamp}`;
const created: { id: string; owner: "user" | "admin" }[] = [];
let idA = "";
let idB = "";
const geo = { latitude: 38.93 + Math.random() * 0.02, longitude: -95.27 + Math.random() * 0.02 };

async function session(browser: Browser, who: "user" | "admin", options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage();
  await dismissOnboarding(page);
  await login(page, who);
  return { context, page };
}

function acceptDialogs(page: Page) {
  page.on("dialog", (d) => void d.accept());
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "desktop", "stateful flow runs once, at desktop width");
});

test("req 12/16/17/19/15: upload as user with map pin, coordinates, location button and no-GPS photo", async ({ browser }) => {
  const { context, page } = await session(browser, "user", {
    permissions: ["geolocation"],
    geolocation: geo,
  });
  await page.goto("/upload");
  await expect(page.getByRole("heading", { name: "Add your viewpoint" })).toBeVisible();
  const lat = page.locator('input[name="latitude"]');
  const lng = page.locator('input[name="longitude"]');

  const map = page.locator(".location-picker .maplibregl-canvas");
  await expect(map).toBeVisible();
  await page.waitForTimeout(1500);
  await map.click({ position: { x: 120, y: 90 } });
  await expect(lat).toHaveValue(/^-?\d+\.\d{5}$/);
  await expect(lng).toHaveValue(/^-?\d+\.\d{5}$/);
  await expect(page.getByRole("img", { name: "Selected location" })).toBeVisible();

  await lat.fill("38.97000");
  await lng.fill("-95.23000");
  await expect(lat).toHaveValue("38.97000");
  await lat.fill("123");
  await expect(page.locator("#latitude-error")).toBeVisible();
  await lat.fill("38.97000");
  await expect(page.locator("#latitude-error")).toHaveCount(0);

  await page.getByRole("button", { name: "Center on my current location" }).click();
  await expect(lat).toHaveValue(geo.latitude.toFixed(5));
  await expect(lng).toHaveValue(geo.longitude.toFixed(5));

  await page.locator("#viewpoint-media").setInputFiles({
    name: "e2e-cover.jpg",
    mimeType: "image/jpeg",
    buffer: await jpeg({ r: 40, g: 120, b: 200 }),
  });
  await expect(page.getByRole("status").filter({ hasText: "No GPS data" })).toHaveText(
    "No GPS data found in photo; please place a pin on the map",
  );
  await expect(lat).toHaveValue(geo.latitude.toFixed(5));

  await page.locator('input[name="title"]').fill(titleA);
  await page.locator(".rich-text-editor-content [contenteditable=true], .rich-text-editor-content").first().click();
  await page.keyboard.type("E2E test viewpoint with a wide view over the river at sunset.");
  await page.locator(".category-groups").getByLabel("Overlook").check();
  await page.locator(".category-groups").getByLabel("River").check();
  await page.locator('input[name="area"]').fill("E2E Neighborhood");

  const saved = page.waitForResponse((r) => r.url().endsWith("/api/viewpoints") && r.request().method() === "POST");
  await page.getByRole("button", { name: /Publish viewpoint/ }).click();
  const res = await saved;
  const body = (await res.json()) as { viewpoint?: { id: string } };
  if (body.viewpoint?.id) created.push({ id: body.viewpoint.id, owner: "user" });
  expect(res.status(), JSON.stringify(body)).toBe(201);
  idA = body.viewpoint!.id;
  await expect(page).toHaveURL(`/viewpoints/${idA}`);

  await expect(page.locator("#viewpoint-title")).toHaveText(titleA);
  await expect(page.locator(".detail-layout img").first()).toBeVisible();
  await expect(page.locator(".detail-layout img").first()).toHaveAttribute("src", /-full\.webp/);
  await expect(page.locator(".detail-location")).toContainText(geo.latitude.toFixed(5));
  await expect(page.locator(".detail-copy .eyebrow")).toHaveText("E2E Neighborhood");
  await expect(page.getByLabel("Categories")).toContainText("Overlook");
  await expect(page.getByLabel("Categories")).toContainText("Sunset");
  const creator = page.locator(".detail-creator a");
  await expect(creator).toHaveAttribute("href", /^\/profiles\/[0-9a-f-]{36}$/);

  await creator.click();
  await expect(page.getByLabel("Profile statistics").locator("div", { hasText: "Viewpoints" }).locator("dd")).toHaveText(/^[1-9]\d*$/);
  await expect(page.getByRole("link", { name: new RegExp(titleA) })).toBeVisible();
  await context.close();
});

test("req 11/2/4/38: new viewpoint appears in the map list for visitors", async ({ page }) => {
  test.skip(!idA);
  await dismissOnboarding(page);
  await page.goto("/");
  await page.getByLabel("Search places").fill(stamp);
  const row = page.locator(".place-row", { hasText: titleA });
  await expect(row).toBeVisible();
  await expect(row).toContainText("E2E Neighborhood");
  await expect(row.locator(".place-excerpt")).toContainText("E2E test viewpoint");
  await expect(row).toContainText("No ratings yet");
  await expect(row.locator("img")).toHaveAttribute("src", /-thumb\.webp/);
  await row.click();
  await expect(page.locator(".selected-card h2")).toHaveText(titleA);
  await expect(page.locator(".selected-card").getByRole("link", { name: "View details" })).toHaveAttribute("href", `/viewpoints/${idA}`);
});

test("req 25/23/22/34: review, favorite + /saved, add photos, gallery, owner edit and photo delete", async ({ browser }) => {
  test.skip(!idA);
  const { context, page } = await session(browser, "user");
  acceptDialogs(page);
  await page.goto(`/viewpoints/${idA}`);

  await page.getByRole("button", { name: "4 stars" }).click();
  await page.getByLabel("Your comment").fill("E2E review comment");
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByText("Your review has been posted.")).toBeVisible();
  await expect(page.locator(".review-summary")).toHaveAttribute("aria-label", "4.0 out of 5 stars, 1 reviews");
  await expect(page.locator(".review-card", { hasText: "E2E review comment" })).toBeVisible();

  await page.getByRole("button", { name: "Save place" }).click();
  await expect(page.locator(".favorite-button")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/saved");
  await expect(page.locator(".saved-card", { hasText: titleA })).toBeVisible();

  await page.goto("/");
  await page.getByLabel("Search places").fill(stamp);
  await expect(page.locator(".place-row", { hasText: titleA })).toContainText("4.0 (1)");

  await page.goto(`/viewpoints/${idA}`);
  await page.getByRole("link", { name: "Upload more photos" }).click();
  await expect(page).toHaveURL(`/viewpoints/${idA}/photos`);
  await page.locator("#more-photos").setInputFiles([
    { name: "e2e-2.png", mimeType: "image/png", buffer: await png({ r: 200, g: 60, b: 60 }) },
    { name: "e2e-3.jpg", mimeType: "image/jpeg", buffer: await jpeg({ r: 60, g: 200, b: 60 }) },
  ]);
  await page.getByRole("button", { name: "Add photos" }).click();
  await expect(page).toHaveURL(`/viewpoints/${idA}`, { timeout: 45_000 });
  const thumbs = page.getByRole("list", { name: "Choose a photo" }).getByRole("button");
  await expect(thumbs).toHaveCount(3);
  await page.getByRole("button", { name: "Next photo" }).click();
  await expect(page.getByText("2 / 3")).toBeVisible();
  await page.keyboard.press("ArrowRight");

  await page.getByRole("button", { name: "Edit viewpoint" }).click();
  await page.locator('.manage-panel input[name="title"]').fill(`${titleA} edited`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#viewpoint-title")).toHaveText(`${titleA} edited`, { timeout: 30_000 });

  await page.getByRole("button", { name: "Show photo 2" }).click();
  await page.getByRole("button", { name: "Delete this photo" }).click();
  await expect(thumbs).toHaveCount(2, { timeout: 30_000 });
  await context.close();
});

test("req 12/28/39: manual pin by admin, user reports it (dup message), admin sees and restores it", async ({ browser }) => {
  const admin = await session(browser, "admin");
  acceptDialogs(admin.page);
  await admin.page.goto("/");
  const canvas = admin.page.locator(".maplibregl-canvas");
  await expect(canvas).toBeVisible();
  await admin.page.waitForTimeout(2000);
  await canvas.click({ button: "right", position: { x: 640, y: 520 } });
  const form = admin.page.locator(".manual-pin-form");
  await expect(form).toBeVisible();
  await form.getByPlaceholder("Name this pin").fill(titleB);
  await form.locator("input[type=file]").setInputFiles({
    name: "e2e-pin.jpg",
    mimeType: "image/jpeg",
    buffer: await jpeg({ r: 120, g: 90, b: 30 }),
  });
  await form.getByLabel("Hill").check();
  const saved = admin.page.waitForResponse((r) => r.url().endsWith("/api/viewpoints") && r.request().method() === "POST");
  await form.getByRole("button", { name: "Submit photo" }).click();
  const res = await saved;
  const body = (await res.json()) as { viewpoint?: { id: string } };
  if (body.viewpoint?.id) created.push({ id: body.viewpoint.id, owner: "admin" });
  expect(res.status(), JSON.stringify(body)).toBe(201);
  idB = body.viewpoint!.id;
  await expect(admin.page).toHaveURL(`/viewpoints/${idB}`);
  await expect(admin.page.locator("#viewpoint-title")).toHaveText(titleB);

  const user = await session(browser, "user");
  await user.page.goto(`/viewpoints/${idB}`);
  await user.page.getByText("Report a problem").click();
  await user.page.getByLabel("What's wrong?").fill("E2E test report");
  await user.page.getByRole("button", { name: "Send report" }).click();
  await expect(user.page.getByText("Thanks, we'll take a look.")).toBeVisible();
  await user.page.reload();
  await user.page.getByText("Report a problem").click();
  await user.page.getByLabel("What's wrong?").fill("E2E duplicate report");
  await user.page.getByRole("button", { name: "Send report" }).click();
  await expect(user.page.getByText("You've already reported this viewpoint. Thanks for letting us know.")).toBeVisible();
  await user.context.close();

  await admin.page.goto("/admin");
  const card = admin.page.locator(".review-card", { hasText: titleB });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Visible · 1 report");
  await expect(card).toContainText("E2E test report");
  await card.getByRole("button", { name: "Restore" }).click();
  await expect(card).toHaveCount(0);

  await admin.page.goto(`/viewpoints/${idB}`);
  await admin.page.getByRole("button", { name: "Delete viewpoint" }).click();
  await expect(admin.page).toHaveURL("/");
  await admin.page.goto(`/viewpoints/${idB}`);
  await expect(admin.page.getByText("We couldn't find that viewpoint.")).toBeVisible();
  await admin.context.close();
});

test("req 34: owner deletes the viewpoint", async ({ browser }) => {
  test.skip(!idA);
  const { context, page } = await session(browser, "user");
  acceptDialogs(page);
  await page.goto(`/viewpoints/${idA}`);
  const favorite = page.locator(".favorite-button");
  if ((await favorite.getAttribute("aria-pressed")) === "true") {
    await favorite.click();
    await expect(favorite).toHaveAttribute("aria-pressed", "false");
  }
  await page.getByRole("button", { name: "Delete viewpoint" }).click();
  await expect(page).toHaveURL("/");
  await page.goto(`/viewpoints/${idA}`);
  await expect(page.getByText("We couldn't find that viewpoint.")).toBeVisible();
  await page.goto("/saved");
  await expect(page.locator(".saved-card", { hasText: stamp })).toHaveCount(0);
  await context.close();
  const orphans = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/viewpoint_reviews?select=viewpoint_id&viewpoint_id=eq.${idA}`,
    { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } },
  ).then((r) => r.json() as Promise<unknown[]>);
  expect.soft(orphans, "reviews of the deleted viewpoint are left behind").toEqual([]);
});

test.afterAll(async ({ browser }, info) => {
  if (info.project.name !== "desktop") return;
  for (const { id, owner } of created) {
    const { context, page } = await session(browser, owner);
    await page.request.delete(`/api/viewpoints/${id}`);
    await context.close();
  }
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/viewpoints?select=id,title&title=like.E2E*`,
    { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } },
  );
  const left = (await res.json()) as { id: string; title: string }[];
  const reviews = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/viewpoint_reviews?select=viewpoint_id&comment=like.E2E*`,
    { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } },
  ).then((r) => r.json() as Promise<unknown[]>);
  console.log(`E2E cleanup: ${reviews.length} orphaned E2E reviews remain (no app path deletes reviews)`);
  console.log(`E2E cleanup: ${left.length} public viewpoints titled "E2E*" remain`, left.map((v) => v.title));
});
