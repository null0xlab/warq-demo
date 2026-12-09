import { chromium } from "@playwright/test";

const BASE = process.env.AUDIT_BASE || "http://127.0.0.1:4173/";
const browser = await chromium.launch();
const errors = [];
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("requestfailed", (r) => {
  if (!r.url().includes("favicon")) errors.push("requestfailed: " + r.url());
});

await page.goto(BASE, { waitUntil: "commit" });
await page.locator(".wq-gate").waitFor({ state: "visible", timeout: 120000 });
await page.getByRole("button", { name: /Start demo as a shopkeeper/i }).click();
await page.locator(".wq-launcher").waitFor({ state: "visible", timeout: 180000 });
await page.waitForTimeout(3000);

const report = {};
report.url = page.url();
report.title = await page.title();

// Dashboard overview numbers.
const statValues = await page.locator(".stat-card .stat-value, .stat-value").allInnerTexts();
report.dashboardStats = statValues.slice(0, 8);

// Products grid on the dashboard catalog.
report.productCards = await page.locator(".product-card, .catalog-card, .sale-card-enhanced, .product-tile").count();
report.pdRows = await page.locator(".pd-row, .product-row, table tbody tr").count();

// Nav to the Product/Analytics view.
async function clickNav(name) {
  const link = page.locator(`.header-nav-link:has-text("${name}")`);
  if (await link.count()) {
    await link.first().click();
    await page.waitForTimeout(2500);
    return true;
  }
  return false;
}
report.navProducts = await clickNav("Products");
if (!report.navProducts) report.navAnalytics = await clickNav("Analytics");
await page.waitForTimeout(2000);

report.topProductRows = await page.locator(".rank-row, .rank-product, .product-rank-row, tbody tr").count();
report.rankThumbs = await page.locator(".rank-product-media img, .product-thumb img").count();
report.imgCount = await page.locator("img").count();
report.brokenImages = await page.$$eval("img", (imgs) =>
  imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute("src")),
);

report.consoleErrors = errors.slice(0, 20);
console.log(JSON.stringify(report, null, 2));
await context.close();
await browser.close();
