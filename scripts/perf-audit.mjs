import { chromium } from "@playwright/test";

const BASE = process.env.AUDIT_BASE || "http://127.0.0.1:4173/";
const browser = await chromium.launch();

async function measure(label, run) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requested = [];
  page.on("response", (r) => {
    const u = r.url().replace(BASE, "");
    requested.push({ u, status: r.status(), type: r.headers()["content-type"] || "" });
  });
  const t0 = Date.now();
  await run(page, requested, t0);
  await context.close();
}

const log = (label, ms, extra = "") => console.log(`${label}: ${ms}ms ${extra}`);

// 1. Cold gate load
{
  const context = await browser.newContext();
  const page = await context.newPage();
  const responses = [];
  let bytes = 0;
  page.on("response", async (r) => {
    const u = r.url();
    if (!u.startsWith(BASE)) return;
    responses.push(u.replace(BASE, ""));
  });
  const t0 = Date.now();
  await page.goto(BASE, { waitUntil: "commit" });
  await page.locator(".wq-gate").waitFor({ state: "visible", timeout: 120000 });
  log("gate-visible", Date.now() - t0);
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      domContentLoaded: Math.round(n.domContentLoadedEventEnd),
      load: Math.round(n.loadEventEnd),
      fcp: fcp ? Math.round(fcp.startTime) : null,
      resources: performance.getEntriesByType("resource").map((e) => ({
        name: e.name.replace(location.origin + "/", ""),
        type: e.initiatorType,
        duration: Math.round(e.duration),
        encoded: e.encodedBodySize,
        decoded: e.decodedBodySize,
      })),
    };
  });
  console.log("nav", JSON.stringify({ domContentLoaded: nav.domContentLoaded, load: nav.load, fcp: nav.fcp }));
  console.log("resources at gate:");
  for (const r of nav.resources) console.log(`  ${r.type.padEnd(8)} ${String(r.encoded).padStart(8)}B ${String(r.duration).padStart(6)}ms ${r.name}`);

  await page.getByRole("button", { name: /Start demo as a shopkeeper/i }).click();
  await page.locator(".wq-launcher").waitFor({ state: "visible", timeout: 120000 });
  log("started-demo", Date.now() - t0);

  // navigate to report / chat and capture new chunks
  const before = new Set(responses);
  await page.locator(".header-nav-link", { hasText: "Analytics" }).click();
  await page.waitForTimeout(4000);
  log("report-open", Date.now() - t0, "new=" + [...new Set(responses)].filter((u) => !before.has(u)).join(","));
  await page.locator(".header-nav-link", { hasText: "Chat" }).click();
  await page.waitForTimeout(4000);
  log("chat-open", Date.now() - t0);
  await context.close();
}

await browser.close();
