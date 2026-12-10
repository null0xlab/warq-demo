import { expect, test } from "@playwright/test";

// Covers the two demo parity features:
//  1. A customer QR-scan URL opens the public warranty page for that exact
//     product — on a first visit (no shopkeeper intro gate) and even when a
//     shopkeeper session is already active in the browser.
//  2. The dashboard Support option (warranty appointment queue) works with the
//     local mock data: schedule, queue, detail and resolve.

function trackErrors(page) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error && error.message ? error.message : error)));
  return errors;
}

async function startDemo(page) {
  await page.goto("/");
  const gate = page.locator(".wq-gate");
  await expect(gate).toBeVisible({ timeout: 60000 });
  await page.getByRole("button", { name: /Start demo as a shopkeeper/i }).click();
  await expect(page.locator(".wq-launcher")).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".wq-gate")).toHaveCount(0);
}

// Desktop shows Support in the header nav; narrow screens show it as a header
// icon button (the nav is hidden below 860px). Wait for whichever one is on
// screen — the header only renders after the dashboard data loads — then click.
function supportEntry(page) {
  return page
    .locator(".header-nav-link:visible, .header-support-button:visible")
    .filter({ hasText: "Support" })
    .first();
}

async function openSupport(page) {
  const entry = supportEntry(page);
  await expect(entry).toBeVisible({ timeout: 60000 });
  await entry.click();
  await expect(page.locator(".wsa-page")).toBeVisible({ timeout: 60000 });
}

const SCAN_A = { code: "WQ-DHK-P1-0001", product: "Samsung Galaxy A15" };
const SCAN_B = { code: "WQ-DHK-P9-0014", product: "Anker PowerCore 20000" };

test.describe("customer QR scan route", () => {
  test("a scan URL opens the warranty page directly, with no shopkeeper gate", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".wq-gate")).toHaveCount(0);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product);
    await expect(page).toHaveURL(new RegExp(`scan/${SCAN_A.code}`));
    const raise = page.getByRole("button", { name: /Raise a warranty claim/i });
    if (await raise.count()) {
      await raise.first().click();
      await expect(page.locator(".public-claim-form")).toBeVisible();
    }
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("each QR code shows its own product", async ({ page }) => {
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });
    await expect(page.locator(".public-warranty-page")).not.toContainText(SCAN_B.product);

    await page.goto(`/#/scan/${SCAN_B.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_B.product, { timeout: 90000 });
    await expect(page.locator(".public-warranty-page")).not.toContainText(SCAN_A.product);
  });

  test("a signed-in shopkeeper still gets the warranty page instead of a redirect", async ({ page }) => {
    await startDemo(page);
    await expect(page.locator(".app-shell")).toBeVisible({ timeout: 60000 });
    await page.evaluate((code) => {
      window.location.hash = `#/scan/${code}`;
    }, SCAN_B.code);
    await expect(page.locator(".public-warranty-page")).toBeVisible({ timeout: 60000 });
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_B.product);
    await expect(page).toHaveURL(new RegExp(`scan/${SCAN_B.code}`));
    await expect(page.locator(".app-shell")).toHaveCount(0);
  });

  test("a scan URL survives a refresh", async ({ page }) => {
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });
    await page.reload();
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });
    await expect(page.locator(".wq-gate")).toHaveCount(0);
  });
});

test.describe("dashboard Support option", () => {
  test("Support is listed in the dashboard and opens a working queue", async ({ page }) => {
    const errors = trackErrors(page);
    await startDemo(page);

    await expect(supportEntry(page)).toBeVisible({ timeout: 60000 });

    await openSupport(page);
    await expect(page.locator(".wsa-chip.active")).toContainText(/Booking open/i);
    await expect(page.locator(".wsa-item").first()).toBeVisible({ timeout: 60000 });
    expect(await page.locator(".wsa-item").count()).toBeGreaterThan(0);

    // Search narrows the queue to matching products.
    await page.locator(".wsa-search input").fill("Samsung");
    await expect(page.locator(".wsa-search-note")).toContainText(/match/i, { timeout: 30000 });
    const searched = await page.locator(".wsa-item strong").allTextContents();
    expect(searched.length).toBeGreaterThan(0);
    expect(searched.every((text) => /Samsung/i.test(text))).toBe(true);
    await page.locator(".wsa-search-clear").click();

    const firstItem = page.locator(".wsa-item").first();
    await expect(firstItem).toBeVisible({ timeout: 30000 });
    const resolvedProduct = (await firstItem.locator("strong").textContent()).trim();
    await firstItem.click();
    await expect(page.locator(".wsa-detail")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".wsa-detail")).toContainText(/Customer problem/i);

    await page.getByRole("button", { name: /Mark resolved/i }).click();
    await expect(page.locator(".wsa-success", { hasText: /Marked resolved/i })).toBeVisible({ timeout: 30000 });

    // The resolved request moves out of the Booked tab into Resolved.
    await page.locator(".wsa-filter", { hasText: "Resolved" }).click();
    await expect(page.locator(".wsa-item", { hasText: resolvedProduct })).toBeVisible({ timeout: 30000 });

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("the appointment schedule editor saves", async ({ page }) => {
    await startDemo(page);
    await openSupport(page);

    const firstDay = page.locator(".wsa-weekday").first();
    await expect(firstDay).toBeVisible({ timeout: 60000 });
    await firstDay.click();
    await page.getByRole("button", { name: /Save appointment days/i }).click();
    await expect(page.locator(".wsa-success", { hasText: /Appointment settings saved/i })).toBeVisible({
      timeout: 30000,
    });
  });

  test("Support stays open after a refresh", async ({ page }) => {
    await startDemo(page);
    await openSupport(page);
    await page.reload();
    await expect(page.locator(".wsa-page")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".wsa-item").first()).toBeVisible({ timeout: 90000 });
  });
});
