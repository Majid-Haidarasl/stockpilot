/**
 * Capture a desktop-first screenshot gallery of every main surface.
 *
 *   OUT_DIR=docs/screenshots/after BASE_URL=http://localhost:5173 node scripts/capture-screens.mjs
 *
 * Desktop 1440x900 (light + dark) for every page; a 390px pass for a few pages only
 * (mobile is checked for "not broken", not polished).
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.env.OUT_DIR ?? "screenshots");
fs.mkdirSync(outDir, { recursive: true });
const baseURL = process.env.BASE_URL ?? "http://localhost:5173";
const password = process.env.E2E_PASSWORD ?? "Passw0rd!";
const email = process.env.SHOT_EMAIL ?? "admin@aftab.test";
const org = new RegExp(process.env.SHOT_ORG ?? "Aftab|آفتاب");

async function login(page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "ورود" }).first().click();
  await page.locator("#username, input[name='username']").first().fill(email);
  await page.locator("#password, input[name='password']").first().fill(password);
  await page.locator("#kc-login, input[type='submit'], button[type='submit']").first().click();
  await page.waitForURL((u) => u.pathname === "/orgs" || u.pathname.startsWith("/t/"), {
    timeout: 60_000,
  });
}

async function pickOrg(page) {
  if (!page.url().includes("/orgs")) await page.goto("/orgs");
  await page.getByText("انتخاب سازمان").first().waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: org }).first().click();
  await page.waitForURL((u) => /\/t\/[^/]+/.test(u.pathname), { timeout: 30_000 });
  return page.url().match(/\/t\/([^/]+)/)?.[1];
}

async function shot(page, name, fullPage = true) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage });
  console.log("wrote", name);
}

async function visit(page, url, name, fullPage = true) {
  try {
    await page.goto(url);
    await shot(page, name, fullPage);
  } catch (err) {
    console.error("failed", name, err?.message ?? err);
  }
}

async function suite(browser, { scheme, suffix, viewport, full }) {
  const context = await browser.newContext({ baseURL, locale: "fa-IR", viewport, colorScheme: scheme });
  await context.addInitScript((mode) => localStorage.setItem("stockpilot.colorMode", mode), scheme);
  const page = await context.newPage();
  await visit(page, "/", `landing-${suffix}`);
  if (full) {
    await visit(page, "/", `landing-fold-${suffix}`, false);
    await visit(page, "/features", `features-${suffix}`);
  }
  await visit(page, "/login", `login-${suffix}`, false);
  await login(page);
  if (full) await shot(page, `orgs-${suffix}`, false);
  const t = await pickOrg(page);
  await visit(page, `/t/${t}/dashboard`, `dashboard-${suffix}`);
  await visit(page, `/t/${t}/orders`, `orders-${suffix}`);
  if (!full) {
    await context.close();
    return;
  }
  await visit(page, `/t/${t}/products`, `products-${suffix}`);
  await visit(page, `/t/${t}/customers`, `customers-${suffix}`);
  await visit(page, `/t/${t}/inventory`, `inventory-${suffix}`);
  await visit(page, `/t/${t}/orders/new`, `order-new-${suffix}`);
  await page.goto(`/t/${t}/orders`);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  const first = page.locator('main a[href*="/orders/"]:not([href$="/new"])').first();
  if (await first.count()) {
    await first.click();
    await shot(page, `order-detail-${suffix}`);
  }
  await visit(page, `/t/${t}/notifications`, `notifications-${suffix}`);
  await visit(page, `/t/${t}/members`, `members-${suffix}`);
  await visit(page, `/t/${t}/audit`, `audit-${suffix}`);
  await visit(page, `/t/${t}/does-not-exist`, `not-found-${suffix}`, false);
  await context.close();
}

const browser = await chromium.launch({ headless: true });
const only = process.env.SHOT_ONLY ?? "";
if (!only || only.includes("light"))
  await suite(browser, { scheme: "light", suffix: "light", viewport: { width: 1440, height: 900 }, full: true });
if (!only || only.includes("dark"))
  await suite(browser, { scheme: "dark", suffix: "dark", viewport: { width: 1440, height: 900 }, full: true });
if (!only || only.includes("mobile"))
  await suite(browser, { scheme: "light", suffix: "mobile-390", viewport: { width: 390, height: 844 }, full: false });
await browser.close();
console.log("done", outDir);
