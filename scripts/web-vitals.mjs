// Measures Core Web Vitals for the demo's first screen (gate) and after the
// dashboard renders, without needing a full Lighthouse install.
import { chromium } from "@playwright/test";

const BASE = process.env.AUDIT_BASE || "http://127.0.0.1:4173/";
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

await page.addInitScript(() => {
  window.__vitals = { lcp: 0, cls: 0, longTasks: 0, tbt: 0 };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.__vitals.lcp = Math.max(window.__vitals.lcp, entry.startTime);
    }
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.hadRecentInput) window.__vitals.cls += entry.value;
    }
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration > 50) {
        window.__vitals.longTasks += 1;
        window.__vitals.tbt += entry.duration - 50;
      }
    }
  }).observe({ type: "longtask", buffered: true });
});

const t0 = Date.now();

// Cache-busting measure of a cold first screen.
const cacheBust = `${BASE}${BASE.includes("?") ? "&" : "?"}v=${Date.now()}`;
await page.goto(cacheBust, { waitUntil: "commit" });
await page.locator(".wq-gate").waitFor({ state: "visible", timeout: 120000 });
const gateMs = Date.now() - t0;

const gate = await page.evaluate(() => {
  const nav = performance.getEntriesByType("navigation")[0];
  const resources = performance.getEntriesByType("resource");
  const encoded = resources.reduce((sum, r) => sum + (r.encodedBodySize || 0), 0);
  const transferred = resources.reduce((sum, r) => sum + (r.transferSize || 0), 0);
  return {
    domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    load: Math.round(nav.loadEventEnd),
    requests: resources.length,
    encodedKB: Math.round(encoded / 1024),
    transferredKB: Math.round(transferred / 1024),
    ...window.__vitals,
  };
});

console.log("== first screen (cold, cache-busted) ==");
console.log(JSON.stringify({ gateVisibleMs: gateMs, ...gate }, null, 2));

// Let the dashboard finish loading and re-read vitals.
await page.getByRole("button", { name: /Start demo as a shopkeeper/i }).click();
await page.locator(".wq-launcher").waitFor({ state: "visible", timeout: 180000 });
await page.waitForTimeout(4000);
const dash = await page.evaluate(() => ({ ...window.__vitals }));
const totalResources = await page.evaluate(() => {
  const resources = performance.getEntriesByType("resource");
  return {
    requests: resources.length,
    transferredKB: Math.round(resources.reduce((s, r) => s + (r.transferSize || 0), 0) / 1024),
  };
});
console.log("== after dashboard ==");
console.log(JSON.stringify({ ...dash, ...totalResources }, null, 2));

await context.close();
await browser.close();
