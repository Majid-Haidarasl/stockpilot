/**
 * Members admin E2E — nav visibility and create dialog (temp password stays in UI state only).
 */
import { expect, test } from "@playwright/test";
import { loginAs, pickOrg } from "../helpers/auth";

test.describe("members admin", () => {
  test("admin can open members page and create dialog", async ({ page }) => {
    await loginAs(page, "admin@aftab.test");
    await pickOrg(page, /Aftab/);
    await expect(page.getByRole("link", { name: "اعضا" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: "اعضا" }).click();
    await expect(page.getByRole("heading", { name: /اعضای سازمان/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "عضو جدید" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByLabel("ایمیل")).toBeVisible();
    await expect(page.getByLabel("رمز اولیه")).toBeVisible();
  });
});
