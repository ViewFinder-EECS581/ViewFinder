import { expect, test } from "@playwright/test";
import { makeJpeg } from "../src/features/upload/exif-fixtures";
import { login } from "./helpers";

test("req 17: GPS and time are read from photo EXIF", async ({ page }) => {
  await login(page, "user", "/upload");
  await expect(page.getByRole("heading", { name: "Add your viewpoint" })).toBeVisible();
  await page.locator("#viewpoint-media").setInputFiles({
    name: "gps.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(makeJpeg({ latitude: 38.9612, longitude: -95.2481, dateTime: "2024:06:03 16:12:09" })),
  });
  await expect(page.locator('input[name="latitude"]')).toHaveValue("38.96120");
  await expect(page.locator('input[name="longitude"]')).toHaveValue("-95.24810");
  await expect(page.getByText("Location filled in from the photo's GPS data.", { exact: false })).toBeVisible();
  await expect(page.locator('input[name="capturedAt"]')).toHaveValue(/^2024-06-03T16:12/);
});

test("req 27/40: upload rejects non-images and oversize files, and flags missing fields", async ({ page }) => {
  await login(page, "user", "/upload");
  const media = page.locator("#viewpoint-media");
  await media.setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really an image") });
  await expect(page.locator("#media-error")).toBeVisible();
  const big = Buffer.alloc(10 * 1024 * 1024 + 10);
  big.set([0xff, 0xd8, 0xff, 0xe0]);
  await media.setInputFiles({ name: "big.jpg", mimeType: "image/jpeg", buffer: big });
  await expect(page.locator("#media-error")).toContainText(/10 MB/);

  await page.getByRole("button", { name: /Publish viewpoint/ }).click();
  expect(await page.locator('input[name="title"]').evaluate((i: HTMLInputElement) => i.validity.valueMissing)).toBe(true);
  await page.locator('input[name="title"]').fill("E2E unsaved");
  await page.locator('input[name="latitude"]').fill("38.95");
  await page.locator('input[name="longitude"]').fill("-95.25");
  await page.getByRole("button", { name: /Publish viewpoint/ }).click();
  await expect(page.locator("#description-error")).toHaveText("Add a description.");
  await expect(page.locator("#media-error")).toHaveText("Add a photo or video to continue.");
  await expect(page).toHaveURL("/upload");
});
