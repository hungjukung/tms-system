import { expect, test } from "@playwright/test";
import { loginWithTemple, payerCard } from "./helpers";

/**
 * 報名時查無信徒：直接在報名頁彈出新增視窗（姓名已帶入），建檔後自動選定這位信徒，
 * 不會離開報名頁，已勾選的項目也不會消失。
 */
test("查無信徒：在報名頁直接新增，建檔後自動選定，已勾選的項目還在", async ({ page }) => {
  const name = `新信徒${Date.now()}`;
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("活動報名", { exact: true }).click();
  await page.locator(".ant-checkbox-wrapper", { hasText: "捐款收費" }).click();

  const card = payerCard(page);
  await card.getByRole("combobox").click();
  await card.getByRole("combobox").fill(name);
  await page.getByRole("button", { name: `新增信徒「${name}」` }).click();

  const modal = page.locator(".ant-modal", { hasText: "新增信徒" }).first();
  await expect(modal.getByLabel("姓名", { exact: true })).toHaveValue(name);
  // 沒填戶籍地址不能送出
  await modal.getByRole("button", { name: /確\s?定|OK/ }).click();
  await expect(modal.getByText("請輸入戶籍地址")).toBeVisible();
  await modal.locator("#householdAddress").fill(`${name}的家`);
  await modal.getByRole("button", { name: /確\s?定|OK/ }).click();

  await expect(page).toHaveURL(/activity-registration/);
  await expect(payerCard(page).locator(".ant-select-selection-item")).toContainText(name);
  await expect(page.getByRole("checkbox", { name: "捐款收費" })).toBeChecked();
});

test("建檔後選擇「前往活動報名」：跳轉但不帶入姓名；選「留在此頁」則不跳轉", async ({ page }) => {
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("信徒管理", { exact: true }).click();
  const add = async (name: string) => {
    await page.getByRole("button", { name: "新增信徒" }).first().click();
    const modal = page.locator(".ant-modal", { hasText: "新增信徒" }).first();
    await modal.locator("#householdAddress").fill(`${name}的家`);
    await modal.getByLabel("姓名", { exact: true }).fill(name);
    await modal.getByRole("button", { name: /確\s?定|OK/ }).click();
    return page.locator(".ant-modal", { hasText: "信徒已建檔" });
  };

  const stay = `留下${Date.now()}`;
  const d1 = await add(stay);
  await d1.getByRole("button", { name: "留在此頁" }).click();
  await expect(page).toHaveURL(/households/);

  const go = `前往${Date.now()}`;
  const d2 = await add(go);
  await d2.getByRole("button", { name: "前往活動報名" }).click();
  await expect(page).toHaveURL(/activity-registration/);
  await expect(payerCard(page).locator(".ant-select-selection-item")).toHaveCount(0);
});
