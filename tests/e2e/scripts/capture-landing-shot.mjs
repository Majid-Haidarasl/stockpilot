/**
 * Regenerates frontend/public/landing/dashboard-{light,dark}.png (the hero product shot).
 * The dashboard API response is mocked with SYNTHETIC numbers so the picture is not an empty state.
 *   OUT_DIR=../../frontend/public/landing BASE_URL=http://localhost:5173 node scripts/capture-landing-shot.mjs
 */
import { chromium } from "@playwright/test";
import fs from "node:fs";
const out = process.env.OUT_DIR; fs.mkdirSync(out, { recursive: true });
const preset = process.env.PRESET ?? "۳۰ روز اخیر";

const now = Date.now();
const day = 86400000;
const iso = (d) => new Date(now - d).toISOString();
const money = (n) => ({ amount: String(n), currency: "IRR" });
const demo = {
  order_counts_by_status: { DRAFT: 6, RESERVED: 11, CONFIRMED: 14, SHIPPED: 38, CANCELLED: 4, EXPIRED: 2 },
  order_count: 75,
  shipped_total: money(1842500000),
  previous: { order_count: 64, shipped_total: money(1590000000) },
  orders_over_time: Array.from({ length: 30 }, (_, i) => ({ day: new Date(now - (29 - i) * day).toISOString().slice(0, 10), count: 1 + ((i * 7 + 3) % 6) + (i > 20 ? 2 : 0) })),
  recent_orders: [
    ["شرکت پخش نیلوفر", 1048, "RESERVED", 126500000, 0.1],
    ["فروشگاه زنجیره‌ای هستی", 1047, "SHIPPED", 342000000, 0.4],
    ["بازرگانی کاوه", 1046, "CONFIRMED", 87400000, 0.9],
    ["سوپرمارکت آرمان", 1045, "SHIPPED", 56800000, 1.2],
    ["پخش مواد غذایی سپهر", 1044, "DRAFT", 214000000, 1.6],
  ].map(([c, n, st, t, d], i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, order_number: n, customer_name: c, status: st, total: money(t), created_at: iso(d * day) })),
  low_stock: [
    ["برنج هاشمی ۱۰ کیلویی", "RICE-10", 12, 40],
    ["روغن مایع ۱.۵ لیتری", "OIL-15", 8, 30],
    ["شکر سفید ۵ کیلویی", "SUG-05", 21, 50],
  ].map(([title, sku, a, th], i) => ({ product_id: `10000000-0000-4000-8000-00000000000${i}`, sku, title, available: a, stock_warning_threshold: th })),
  range_from: iso(30 * day), range_to: iso(0),
};
const browser = await chromium.launch({ headless: true });
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ baseURL: "http://localhost:5173", locale: "fa-IR", viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  await ctx.addInitScript((m) => localStorage.setItem("stockpilot.colorMode", m), scheme);
  const page = await ctx.newPage();
  await page.route("**/api/v1/tenants/*/dashboard?*", (r) => r.fulfill({ json: demo }));
  await page.goto("/login");
  await page.getByRole("button", { name: "ورود" }).first().click();
  await page.locator("#username, input[name='username']").first().fill("admin@aftab.test");
  await page.locator("#password, input[name='password']").first().fill(process.env.E2E_PASSWORD ?? "Passw0rd!");
  await page.locator("#kc-login, input[type='submit'], button[type='submit']").first().click();
  await page.waitForURL((u) => u.pathname === "/orgs" || u.pathname.startsWith("/t/"), { timeout: 60000 });
  if (!page.url().includes("/t/")) {
    await page.getByRole("button", { name: /Aftab|آفتاب/ }).first().click();
    await page.waitForURL((u) => /\/t\/[^/]+/.test(u.pathname));
  }
  await page.getByRole("button", { name: preset }).first().click().catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/dashboard-${scheme}.png`, fullPage: false });
  console.log("wrote", scheme);
  await ctx.close();
}
await browser.close();
