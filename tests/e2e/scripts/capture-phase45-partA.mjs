/**
 * Capture Phase 4.5 Part A after screenshots (changed surfaces).
 * Prefer BASE_URL=http://localhost:5173 against the main compose.dev stack.
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "docs",
  "reports",
  "phase45-partA-screenshots",
  "after",
);
fs.mkdirSync(outDir, { recursive: true });

const baseURL = process.env.BASE_URL ?? "http://localhost:5173";
const password = process.env.E2E_PASSWORD ?? "Passw0rd!";

async function login(page, email) {
  await page.goto("/login");
  await page.getByRole("button", { name: "ورود" }).click();
  await page.locator("#username, input[name='username']").first().fill(email);
  await page.locator("#password, input[name='password']").first().fill(password);
  await page.locator("#kc-login, input[type='submit'], button[type='submit']").first().click();
  await page.waitForURL(
    (url) => url.pathname === "/orgs" || url.pathname.startsWith("/t/"),
    { timeout: 60_000 },
  );
}

async function pickOrg(page, orgName) {
  if (!page.url().includes("/orgs")) await page.goto("/orgs");
  await page.getByText("انتخاب سازمان").waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: orgName }).first().click();
  await page.waitForURL((url) => /\/t\/[^/]+/.test(url.pathname), { timeout: 30_000 });
}

async function shot(page, name) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });
  console.log("wrote", name);
}

async function captureSuite(browser, { colorScheme, suffix, viewport }) {
  const context = await browser.newContext({
    baseURL,
    locale: "fa-IR",
    viewport,
    colorScheme,
  });
  await context.addInitScript((mode) => {
    localStorage.setItem("stockpilot.colorMode", mode);
  }, colorScheme);
  const page = await context.newPage();

  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await shot(page, `landing-${suffix}`);

  await page.goto("/features");
  await page.waitForLoadState("networkidle");
  await shot(page, `features-${suffix}`);

  await login(page, "admin@aftab.test");
  await pickOrg(page, /Aftab|آفتاب/);
  const tenantId = page.url().match(/\/t\/([^/]+)/)?.[1];

  await page.goto(`/t/${tenantId}`);
  await page.waitForLoadState("networkidle");
  await shot(page, `dashboard-${suffix}`);

  await page.goto(`/t/${tenantId}/customers`);
  await page.waitForLoadState("networkidle");
  await shot(page, `customers-${suffix}`);
  const editBtn = page.getByRole("button", { name: /ویرایش|Edit/i }).first();
  if (await editBtn.count()) {
    await editBtn.click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    await shot(page, `customers-edit-${suffix}`);
    await page.keyboard.press("Escape");
  }

  await page.goto(`/t/${tenantId}/orders/new`);
  await page.waitForLoadState("networkidle");
  await shot(page, `orders-new-${suffix}`);

  await page.goto(`/t/${tenantId}/orders`);
  await page.waitForLoadState("networkidle");
  await shot(page, `orders-list-${suffix}`);
  const firstOrder = page.locator('a[href*="/orders/"]').first();
  if (await firstOrder.count()) {
    await firstOrder.click();
    await page.waitForLoadState("networkidle");
    await shot(page, `orders-detail-${suffix}`);
  }

  await page.goto(`/t/${tenantId}/members`);
  await page.waitForLoadState("networkidle");
  await shot(page, `members-${suffix}`);
  const invite = page.getByRole("button", { name: /افزودن|دعوت|عضو جدید/i }).first();
  if (await invite.count()) {
    await invite.click();
    await page.getByRole("dialog").waitFor({ timeout: 10_000 });
    await shot(page, `members-create-${suffix}`);
    await page.keyboard.press("Escape");
  }

  await context.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  await captureSuite(browser, {
    colorScheme: "dark",
    suffix: "dark-desktop",
    viewport: { width: 1440, height: 900 },
  });
  await captureSuite(browser, {
    colorScheme: "light",
    suffix: "light-desktop",
    viewport: { width: 1440, height: 900 },
  });
  await captureSuite(browser, {
    colorScheme: "dark",
    suffix: "mobile-390",
    viewport: { width: 390, height: 844 },
  });
  await browser.close();
  console.log("done", outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
