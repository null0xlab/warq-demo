import { chromium } from "@playwright/test";

const BASE = process.env.AUDIT_BASE || "http://127.0.0.1:4173/";
const VIEWS = ["dashboard", "requests", "qrs", "sales", "analytics", "chat", "notifications", "profile", "subscription"];
const browser = await chromium.launch();

async function run(label, viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`${m.text()}`.slice(0, 160));
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 160)));

  await page.goto(BASE, { waitUntil: "commit" });
  await page.locator(".wq-gate").waitFor({ state: "visible", timeout: 120000 });
  await page.getByRole("button", { name: /Start demo as a shopkeeper/i }).click();
  await page.locator(".wq-launcher").waitFor({ state: "visible", timeout: 180000 });
  await page.waitForTimeout(2500);

  console.log(`\n### ${label} ${viewport.width}x${viewport.height}`);
  for (const view of VIEWS) {
    await page.evaluate((v) => {
      window.location.hash = `#/app/${v}`;
    }, view);
    await page.waitForTimeout(1800);
    const info = await page.evaluate(() => {
      const de = document.documentElement;
      const overflowX = de.scrollWidth - de.clientWidth;
      // find the widest overflowing elements
      const offenders = [];
      for (const el of document.querySelectorAll("body *")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > de.clientWidth + 2) {
          const cls = (el.className && typeof el.className === "string" ? el.className : "").split(" ")[0];
          offenders.push(`${el.tagName.toLowerCase()}${cls ? "." + cls : ""} right=${Math.round(r.right)}`);
          if (offenders.length >= 4) break;
        }
      }
      const small = [];
      for (const el of document.querySelectorAll("button, a, [role=button]")) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.height < 28 || r.width < 28)) {
          const label = (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 22);
          small.push(`${label || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
          if (small.length >= 4) break;
        }
      }
      const heading = document.querySelector("h1, .page-title, .eyebrow");
      return {
        overflowX,
        offenders,
        smallTap: small,
        heading: (heading?.textContent || "").trim().slice(0, 48),
        nodes: document.querySelectorAll("main *").length,
      };
    });
    console.log(
      `${view.padEnd(14)} overflow=${String(info.overflowX).padStart(4)} nodes=${String(info.nodes).padStart(5)} "${info.heading}"${
        info.offenders.length ? "  OVERFLOW: " + info.offenders.join(" | ") : ""
      }${info.smallTap.length ? "  small: " + info.smallTap.join(", ") : ""}`,
    );
  }
  if (errors.length) console.log("errors:", [...new Set(errors)].slice(0, 8).join(" ~ "));
  await context.close();
}

await run("desktop", { width: 1440, height: 900 });
await run("tablet", { width: 834, height: 1112 });
await run("mobile", { width: 390, height: 844 });
await browser.close();
