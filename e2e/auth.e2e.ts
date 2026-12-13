import { expect, test } from "@playwright/test";
import { dismissOnboarding, login, users } from "./helpers";

test.describe("auth (req 6/15/33)", () => {
  for (const path of ["/upload", "/profile", "/saved", "/admin"]) {
    test(`unauthenticated ${path} redirects to /login?next=`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
      await expect(page.locator('input[name="email"]')).toBeVisible();
    });
  }

  test("login returns to next, sign out from header", async ({ page }) => {
    await dismissOnboarding(page);
    await page.goto("/saved");
    await expect(page).toHaveURL(/\/login\?next=%2Fsaved/);
    await page.locator('input[name="email"]').fill(users.user.email);
    await page.locator('input[name="password"]').fill(users.user.password);
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL("/saved");
    await expect(page.getByRole("heading", { name: "Saved views" })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL("/saved");

    await page.goto("/");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in or create an account" })).toBeVisible();
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile/);
  });

  for (const next of ["/.//evil.com", "/%5Cevil.com", "//evil.com", "/\\evil.com"]) {
    test(`open redirect payload next=${next} stays on the app`, async ({ page }) => {
      await page.goto(`/login?next=${next}`);
      await page.locator('input[name="email"]').fill(users.user.email);
      await page.locator('input[name="password"]').fill(users.user.password);
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL((url) => url.pathname !== "/login", { timeout: 30_000 });
      await page.waitForTimeout(1000);
      expect(new URL(page.url()).host).toBe("localhost:3000");
    });
  }

  test("wrong password shows an error; create-account form validates", async ({ page }) => {
    await page.goto("/login");
    await page.locator('input[name="email"]').fill(users.user.email);
    await page.locator('input[name="password"]').fill("definitely-wrong-pw");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole("button", { name: "Create account" }).first().click();
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await page.locator('input[name="email"]').fill("not-an-email");
    await page.locator('input[name="password"]').fill("short");
    const valid = await page.locator("form.auth-form").evaluate((f: HTMLFormElement) => f.checkValidity());
    expect(valid).toBe(false);
    expect(await page.locator('input[name="password"]').evaluate((i: HTMLInputElement) => i.validity.tooShort)).toBe(true);

    await page.getByRole("button", { name: "Sign in" }).first().click();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  });

  test("/reset-password without a recovery link shows the invalid state", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByText("Invalid or expired reset link.")).toBeVisible();
    await expect(page.getByLabel("New password")).toHaveCount(0);
  });

  test("profile editor saves display name and bio; public profile shows counts", async ({ page }) => {
    await login(page, "user", "/profile");
    await expect(page).toHaveURL("/profile");
    const name = page.locator('input[name="display_name"]');
    const bio = page.locator('textarea[name="bio"]');
    await expect(name).toBeVisible();
    const original = { name: await name.inputValue(), bio: await bio.inputValue() };
    const stamp = `E2E ${Date.now()}`;
    try {
      await name.fill(`${original.name || "Tester"} E2E`);
      await bio.fill(`${stamp} bio`);
      await page.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("Profile saved.")).toBeVisible();
      await page.reload();
      await expect(bio).toHaveValue(`${stamp} bio`);
      await expect(name).toHaveValue(`${original.name || "Tester"} E2E`);

      await page.getByRole("link", { name: "View your public profile" }).click();
      await expect(page).toHaveURL(/\/profiles\/[0-9a-f-]{36}$/);
      await expect(page.getByText(`${stamp} bio`)).toBeVisible();
      const stats = page.getByLabel("Profile statistics");
      for (const label of ["Viewpoints", "Photos", "Favorites received"]) {
        await expect(stats.locator("div", { hasText: label }).locator("dd")).toHaveText(/^\d+$/);
      }
    } finally {
      await page.goto("/profile");
      await name.fill(original.name);
      await bio.fill(original.bio);
      await page.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("Profile saved.")).toBeVisible();
    }
  });

  test("non-admin sees Not authorized on /admin", async ({ page }) => {
    await login(page, "user", "/admin");
    await expect(page).toHaveURL("/admin");
    await expect(page.getByText("Not authorized.")).toBeVisible();
  });
});
