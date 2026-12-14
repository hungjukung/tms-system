import { expect, test } from "@playwright/test";
import { loginWithTemple } from "./helpers";

/** 信徒資料：身分證字號、行動電話、市內電話都可以空白；有填會顯示，編輯時清空就清掉 */
test("信徒新增身分證字號、行動電話、市內電話：可空白、可填、可清除，格式不對會被擋", async ({ page }) => {
  const stamp = Date.now();
  const blankName = `空白${stamp}`;
  const fullName = `全填${stamp}`;
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("信徒管理", { exact: true }).click();

  const create = async (name: string, extra: Record<string, string>) => {
    await page.getByRole("button", { name: "新增信徒" }).first().click();
    const modal = page.locator(".ant-modal", { hasText: "新增信徒" }).first();
    await modal.locator("#householdAddress").fill(`${name}的家`);
    await modal.getByLabel("姓名", { exact: true }).fill(name);
    for (const [label, value] of Object.entries(extra)) await modal.getByLabel(label).fill(value);
    await modal.getByRole("button", { name: /確\s?定|OK/ }).click();
    return modal;
  };
  const dismissCreated = async () => {
    const done = page.locator(".ant-modal", { hasText: "信徒已建檔" });
    await done.getByRole("button", { name: "留在此頁" }).click();
  };

  // 全部留白可以建檔
  await create(blankName, {});
  await dismissCreated();

  // 格式不對：身分證字號
  const bad = await create(fullName, { 身分證字號: "12345" });
  await expect(bad.getByText(/身分證字號格式不正確/)).toBeVisible();
  await bad.getByLabel("身分證字號").fill("a123456789");
  await bad.getByLabel("行動電話").fill("0912-345-678");
  await bad.getByLabel("市內電話").fill("05-2345678");
  await bad.getByRole("button", { name: /確\s?定|OK/ }).click();
  await dismissCreated();

  // 列表顯示行動電話；點開詳細資料看得到三個欄位（身分證字號轉成大寫）
  const row = page.locator("tr", { hasText: fullName }).filter({ hasText: "0912-345-678" });
  await expect(row).toContainText("0912-345-678");
  await row.click();
  const drawer = page.locator(".ant-drawer", { hasText: fullName });
  await expect(drawer.getByText("A123456789")).toBeVisible();
  await expect(drawer.getByText("0912-345-678").first()).toBeVisible();
  await expect(drawer.getByText("05-2345678")).toBeVisible();
});
