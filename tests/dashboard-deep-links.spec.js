import { expect, test } from "@playwright/test";

// Deep-link shortcuts from the dashboard Business Action Center / KPI cards /
// product spotlights must land on the exact destination subsection, survive a
// page refresh, and honour browser back/forward. See src/section-nav.js.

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

/** Waits until the smooth scroll from useSectionScroll has fully stopped. */
async function waitForScrollSettled(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let last = -1;
        let stableFrames = 0;
        const tick = () => {
          const y = window.scrollY;
          if (y === last) stableFrames += 1;
          else stableFrames = 0;
          last = y;
          if (stableFrames > 12) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

/**
 * Asserts the section heading is on screen and clear of the sticky header —
 * i.e. the deep link actually landed on the requested block, not just the page.
 */
async function expectSectionAligned(page, id) {
  await expect(page.locator(`#${id}`)).toBeVisible({ timeout: 30000 });
  await waitForScrollSettled(page);
  const rect = await page.evaluate((targetId) => {
    const el = document.getElementById(targetId);
    const header = document.querySelector(".app-header");
    return {
      top: el.getBoundingClientRect().top,
      headerHeight: header ? header.getBoundingClientRect().height : 0,
      viewport: window.innerHeight,
      scrollY: window.scrollY,
    };
  }, id);
  // A section already below the header needs no scroll (scrollY can be 0); what
  // matters is that the heading is revealed and never hidden behind the header.
  expect(rect.top, `${id} must sit below the sticky header (top=${rect.top}, header=${rect.headerHeight})`).toBeGreaterThanOrEqual(
    rect.headerHeight - 2,
  );
  expect(rect.top, `${id} must be inside the viewport (top=${rect.top}, vp=${rect.viewport})`).toBeLessThan(rect.viewport);
}

test.describe("dashboard deep-link shortcuts", () => {
  test("expiring warranties opens the warranty coverage section, survives refresh and back/forward", async ({ page }) => {
    const errors = trackErrors(page);
    await startDemo(page);

    await page.locator(".ops-item", { hasText: "Warranties expiring within 30 days" }).click();
    await expect(page).toHaveURL(/section=report-expiring-warranties/, { timeout: 30000 });
    await expect(page.locator(".page.report-page")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".report-tab-btn.active")).toContainText(/Warranty Analytics/i);
    await expect(page.locator("#report-warranty-coverage .report-segment-pill.active")).toContainText(/Expiring/i);
    await expectSectionAligned(page, "report-warranty-coverage");

    const reportUrl = page.url();

    await test.step("a page refresh keeps the exact section", async () => {
      await page.reload();
      await expect(page).toHaveURL(/section=report-expiring-warranties/, { timeout: 30000 });
      await expect(page.locator(".report-tab-btn.active")).toContainText(/Warranty Analytics/i, { timeout: 30000 });
      await expect(page.locator("#report-warranty-coverage .report-segment-pill.active")).toContainText(/Expiring/i);
      await expectSectionAligned(page, "report-warranty-coverage");
    });

    await test.step("browser back returns to the dashboard and forward restores the section", async () => {
      await page.goBack();
      await expect(page.locator(".dashboard-page")).toBeVisible({ timeout: 30000 });
      await page.goForward();
      await expect(page.locator(".page.report-page")).toBeVisible({ timeout: 30000 });
      await expect(page).toHaveURL(/section=report-expiring-warranties/);
      expect(page.url()).toBe(reportUrl);
      await expectSectionAligned(page, "report-warranty-coverage");
    });

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("expired warranties shortcut pre-selects the expired coverage filter", async ({ page }) => {
    const errors = trackErrors(page);
    await startDemo(page);

    await page.locator(".ops-item", { hasText: "Expired warranties total" }).click();
    await expect(page).toHaveURL(/section=report-expired-warranties/, { timeout: 30000 });
    await expect(page.locator("#report-warranty-coverage .report-segment-pill.active")).toContainText(/Expired/i, {
      timeout: 30000,
    });
    await expectSectionAligned(page, "report-warranty-coverage");

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("registered customers KPI opens the customer analytics section", async ({ page }) => {
    const errors = trackErrors(page);
    await startDemo(page);

    await page.locator(".kpi-card.tone-teal").click();
    await expect(page).toHaveURL(/section=report-customers/, { timeout: 30000 });
    await expect(page.locator(".report-tab-btn.active")).toContainText(/Customer Analytics/i, { timeout: 30000 });
    await expectSectionAligned(page, "report-customers");

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("most-returned spotlight opens the ranking sorted by returns", async ({ page }) => {
    const errors = trackErrors(page);
    await startDemo(page);

    await page.getByRole("button", { name: /View Most Returned/i }).click();
    await expect(page).toHaveURL(/section=products-most-returned/, { timeout: 30000 });
    await expect(page.locator(".top-products-page")).toBeVisible({ timeout: 30000 });
    await expect(page.locator(".rankings-select select").first()).toHaveValue("returns:desc");
    await expect(page.locator("h1")).toContainText(/Most Returned Products/i);
    await expectSectionAligned(page, "products-rankings");

    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });
});
