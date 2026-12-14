import { expect, type Page } from "@playwright/test";
import sharp from "sharp";

export const users = {
  user: { email: process.env.E2E_USER_EMAIL!, password: process.env.E2E_USER_PASSWORD! },
  admin: { email: process.env.E2E_ADMIN_EMAIL!, password: process.env.E2E_ADMIN_PASSWORD! },
};

export async function dismissOnboarding(page: Page) {
  await page.addInitScript(() =>
    window.localStorage.setItem("viewfinder:first-visit-onboarding", "dismissed"),
  );
}

export async function login(page: Page, who: keyof typeof users, next = "/") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.locator('input[name="email"]').fill(users[who].email);
  await page.locator('input[name="password"]').fill(users[who].password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((url) => url.pathname !== "/login", { timeout: 30_000 });
}

export async function openList(page: Page) {
  const toggle = page.getByRole("button", { name: "Places list" });
  if (await toggle.isVisible()) {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  }
  await expect(page.locator(".place-row").first()).toBeVisible({ timeout: 20_000 });
}

export async function openMenu(page: Page) {
  const toggle = page.getByRole("button", { name: "Places list" });
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
}

export async function jpeg(color: { r: number; g: number; b: number }) {
  return sharp({ create: { width: 320, height: 240, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

export async function png(color: { r: number; g: number; b: number }) {
  return sharp({ create: { width: 320, height: 240, channels: 3, background: color } })
    .png()
    .toBuffer();
}
