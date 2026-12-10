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

  test("the scanned product shows its own image and details block", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });

    const image = page.locator(".public-product-image img");
    await expect(image).toBeVisible();
    const src = await image.getAttribute("src");
    expect(src, "product image src").toContain("assets/products/");

    // The image actually resolves (naturalWidth > 0) rather than a broken icon.
    const loaded = await image.evaluate((node) => node.complete && node.naturalWidth > 0);
    expect(loaded, "product image failed to load").toBe(true);

    await expect(page.locator(".public-product-category")).toBeVisible();
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("a missing product image falls back to the bundled placeholder", async ({ page }) => {
    // Force a broken source; the demo's image fallback swaps in the default art.
    await page.route("**/assets/products/*.svg", (route) => route.abort());
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });
    const image = page.locator(".public-product-image img");
    await expect(image).toHaveAttribute("src", /default-product\.svg/, { timeout: 30000 });
  });

  test("the support chat triages a problem and can resolve it", async ({ page }) => {
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });

    const panel = page.locator(".pws-panel");
    await expect(panel).toBeVisible({ timeout: 60000 });
    await page.getByRole("button", { name: /Report a problem & book a visit/i }).click();

    await expect(page.locator(".pws-body textarea")).toBeVisible({ timeout: 60000 });
    await page.locator(".pws-body textarea").fill("The battery drains very fast and the phone heats up while charging.");
    await page.getByRole("button", { name: /Get step-by-step help/i }).click();

    // The deterministic triage engine returns a three-step safe-check ladder.
    await expect(page.locator(".pws-transcript")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".pws-step-card")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".pws-causes")).toContainText(/battery/i);

    await page.getByRole("button", { name: /Yes, it solved it/i }).click();
    await expect(page.locator(".pws-banner.success", { hasText: /Problem resolved/i })).toBeVisible({
      timeout: 30000,
    });
  });

  test("a customer can book a shop visit date end to end", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`/#/scan/${SCAN_B.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_B.product, { timeout: 90000 });

    await expect(page.locator(".pws-panel")).toBeVisible({ timeout: 60000 });
    await page.getByRole("button", { name: /Report a problem & book a visit/i }).click();
    await expect(page.locator(".pws-body textarea")).toBeVisible({ timeout: 60000 });
    await page.locator(".pws-body textarea").fill("The power bank only charges to half and then stops.");

    await page.getByRole("button", { name: /Skip to visit date/i }).click();
    const chip = page.locator(".pws-dates .pws-date-chip").first();
    await expect(chip).toBeVisible({ timeout: 30000 });
    await chip.click();

    await expect(page.locator(".pws-phone-form")).toBeVisible({ timeout: 30000 });
    await page.locator(".pws-phone-form input").fill("01712345678");
    await page.getByRole("button", { name: /Confirm visit/i }).click();

    await expect(page.locator(".pws-success", { hasText: /Visit booked/i })).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".pws-receipt")).toContainText(/\*\*\*5678/);
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("the product image and booking UI fit a mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/#/scan/${SCAN_A.code}`);
    await expect(page.locator(".public-warranty-page")).toContainText(SCAN_A.product, { timeout: 90000 });
    await expect(page.locator(".public-product-image img")).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "horizontal overflow on mobile").toBeLessThanOrEqual(1);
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
