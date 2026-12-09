import { expect, test } from "@playwright/test";
import { loginWithTemple, payerCard } from "./helpers";

/**
 * 報名時查無信徒 → 詢問後跳到新增信徒（姓名已帶入）→ 建檔後詢問 → 可直接把姓名帶回報名畫面。
 */
test("查無信徒：詢問後前往新增，建檔後帶入姓名回到活動報名", async ({ page }) => {
  const name = `新信徒${Date.now()}`;
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("活動報名", { exact: true }).click();

  // 在報名者搜尋一個不存在的人
  const card = payerCard(page);
  await card.getByRole("combobox").click();
  await card.getByRole("combobox").fill(name);
  await page.getByRole("button", { name: `新增信徒「${name}」` }).click();

  // 先詢問；取消就留在原地
  const ask = page.locator(".ant-modal-confirm", { hasText: "查無此信徒" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: /取\s?消/ }).click();
  await expect(page).toHaveURL(/activity-registration/);

  // 再來一次，這次同意
  await card.getByRole("combobox").fill(name);
  await page.getByRole("button", { name: `新增信徒「${name}」` }).click();
  await page.locator(".ant-modal-confirm", { hasText: "查無此信徒" }).getByRole("button", { name: "前往新增信徒" }).click();

  // 跳到信徒頁，新增視窗已開、姓名已帶入
  await expect(page).toHaveURL(/households/);
  const modal = page.locator(".ant-modal", { hasText: "新增信徒" }).first();
  await expect(modal.getByLabel("姓名", { exact: true })).toHaveValue(name);
  await modal.locator("#householdAddress").fill(`${name}的家`);
  await modal.getByRole("button", { name: /確\s?定|OK/ }).click();

  // 建檔後詢問；同意帶入姓名
  const done = page.locator(".ant-modal", { hasText: "信徒已建檔" });
  await expect(done).toBeVisible();
  await done.getByRole("button", { name: "帶入姓名並前往報名" }).click();

  await expect(page).toHaveURL(/activity-registration/);
  await expect(payerCard(page).locator(".ant-select-selection-item")).toContainText(name);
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
