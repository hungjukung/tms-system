import { expect, test } from "@playwright/test";
import { apiAs, chooseOption, login, loginWithTemple } from "./helpers";

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    window.print = () => undefined;
  });
});

test("資料列印：只有總幹事看得到，列出所有文件", async ({ page }) => {
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("資料列印", { exact: true }).click();
  await expect(page).toHaveURL(/print-center/);
  for (const t of ["郵寄標籤", "太歲燈牌", "內殿光明燈燈牌", "內殿平安燈燈牌", "祭改名條", "疏文：祭改", "疏文：普渡", "疏文：進香", "疏文：念經"]) {
    await expect(page.locator(".ant-card-head-title", { hasText: t })).toBeVisible();
  }
});

for (const user of ["volunteer", "dataentry", "viewer"]) {
  test(`資料列印：${user} 沒有選單也進不去`, async ({ page }) => {
    await login(page, user);
    await expect(page.getByRole("button", { name: /登\s*出/ })).toBeVisible();
    await expect(page.locator(".ant-menu").getByText("資料列印", { exact: true })).toHaveCount(0);
    await page.goto("/print-center");
    await expect(page).not.toHaveURL(/print-center/);
  });
}

test("太歲燈牌：選太歲燈燈牆，列出點燈的人與歲數／生日，列印出左格姓名右格歲數生日", async ({ page, request }) => {
  const api = await apiAs(request, "director");
  const templeId = await api.templeId();
  const stamp = Date.now();
  const wallName = `太歲牌牆-${stamp}`;
  const wall = await api.post("/lantern/walls", { templeId, name: wallName, year: 2027, isTaisuiWall: true });
  await api.post(`/lantern/walls/${wall.id}/slots`, {
    prefix: "T",
    positions: [1, 2].map((c) => ({ row: 1, column: c, gridRow: 1, gridColumn: c })),
  });
  const member = await api.post("/members", {
    householdAddress: `牌-${stamp}`,
    name: `周寶${stamp % 1000}`,
    gender: "UNKNOWN",
    birthDateSolar: "1967-10-06",
  });
  const slots = await api.get(`/lantern/walls/${wall.id}/slots`);
  await api.post("/lantern/claims", { slotId: slots[0].id, lanternType: "太歲燈", memberId: member.id, amount: 500 });
  await api.post("/lantern/claims", { slotId: slots[1].id, lanternType: "太歲燈", walkInName: "臨櫃甲", amount: 500 });

  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("資料列印", { exact: true }).click();
  const card = page.locator(".ant-card").filter({ has: page.locator(".ant-card-head-title", { hasText: "太歲燈牌" }) });
  await card.getByRole("combobox").click();
  await chooseOption(page, wallName);

  // 列出兩個人：建檔信徒算出虛歲 61 歲與民國生日；臨櫃香客沒有生日，會提醒
  await expect(card.getByText("61 歲")).toBeVisible();
  await expect(card.getByText("56年10月06日吉時")).toBeVisible();
  await expect(card.getByText("有 1 位沒有建檔生日")).toBeVisible();

  const popupPromise = page.waitForEvent("popup");
  await card.getByRole("button", { name: /列印（2 張）/ }).click();
  const body = (await popupPromise).locator("body");
  await expect(body).toContainText(member.name);
  await expect(body).toContainText("61 歲");
  await expect(body).toContainText("56年10月06日吉時");
  await expect(body).toContainText("臨櫃甲");
});

test("光明燈／文昌燈／發財燈貼紙：依燈種篩選，兩列：姓名＋歲數、出生年月日，尺寸可調", async ({ page, request }) => {
  const api = await apiAs(request, "director");
  const templeId = await api.templeId();
  const stamp = Date.now();
  const wallName = `貼紙牆-${stamp}`;
  const wall = await api.post("/lantern/walls", { templeId, name: wallName, year: 2027 });
  await api.post(`/lantern/walls/${wall.id}/slots`, {
    prefix: "S",
    positions: [1, 2, 3].map((c) => ({ row: 1, column: c, gridRow: 1, gridColumn: c })),
  });
  const slots = await api.get(`/lantern/walls/${wall.id}/slots`);
  const mk = async (name: string, birth: string) =>
    api.post("/members", { householdAddress: `貼-${name}-${stamp}`, name, gender: "UNKNOWN", birthDateSolar: birth });
  const a = await mk(`貼甲${stamp % 1000}`, "1991-06-21");
  const b = await mk(`貼乙${stamp % 1000}`, "1979-07-16");
  await api.post("/lantern/claims", { slotId: slots[0].id, lanternType: "光明燈", memberId: a.id, amount: 600 });
  await api.post("/lantern/claims", { slotId: slots[1].id, lanternType: "平安燈(大)", memberId: b.id, amount: 5000 });
  await api.post("/lantern/claims", { slotId: slots[2].id, lanternType: "光明燈", walkInName: "臨櫃乙", amount: 600 });

  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("資料列印", { exact: true }).click();
  const card = page.locator(".ant-card").filter({ has: page.locator(".ant-card-head-title", { hasText: "貼紙" }) });
  await card.getByRole("combobox").click();
  await chooseOption(page, wallName);

  // 只列光明燈（平安燈不在這三種裡）；歲數 = 2027 - 1991 + 1 = 37
  await expect(card.getByText(`貼甲${stamp % 1000}　37歲`)).toBeVisible();
  await expect(card.getByText("80年06月21日吉時")).toBeVisible();
  await expect(card.getByText(`貼乙${stamp % 1000}`)).toHaveCount(0);
  await expect(card.getByText("有 1 位沒有建檔生日")).toBeVisible();

  await card.getByRole("spinbutton", { name: "貼紙長度" }).fill("7");
  const popupPromise = page.waitForEvent("popup");
  await card.getByRole("button", { name: /列印（2 張）/ }).click();
  const popup = await popupPromise;
  const body = popup.locator("body");
  await expect(body).toContainText(`貼甲${stamp % 1000}　37歲`);
  await expect(body).toContainText("80年06月21日吉時");
  await expect(body).toContainText("臨櫃乙");
  await expect(body).not.toContainText(`貼乙${stamp % 1000}`);
  expect(await popup.content()).toContain("width: 70mm");
});

test("資料列印：一般捐獻明細可切換當日／當月／年度／自訂區間", async ({ page, request }) => {
  const api = await apiAs(request, "director");
  const templeId = await api.templeId();
  const payer = `明細捐款人${Date.now()}`;
  await api.post("/activities/submit", {
    donations: [{ templeId, walkInName: payer, type: "GENERAL", amount: 777 }],
  });
  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("資料列印", { exact: true }).click();
  const card = page.locator(".ant-card").filter({ has: page.locator(".ant-card-head-title", { hasText: "一般捐獻明細" }) });
  await expect(card.locator(".ant-table-row", { hasText: payer })).toBeVisible();
  for (const label of ["當月", "年度"]) {
    await card.locator("label.ant-radio-button-wrapper", { hasText: label }).click();
    await expect(card.locator(".ant-table-row", { hasText: payer })).toBeVisible();
  }
  // 勾選 → 輸出捐獻紅單
  await expect(card.getByText("請先在下方勾選要輸出的項目")).toBeVisible();
  await expect(card.getByRole("textbox", { name: "紅單標題" })).toHaveValue("一般捐獻");
  await card.locator(".ant-table-row", { hasText: payer }).getByRole("checkbox").check();
  await expect(card.getByText(/已勾選 1 張（A4 橫式 1 頁，一頁 5 張）/)).toBeVisible();
  const pdfDownload = page.waitForEvent("download");
  await card.getByRole("button", { name: "輸出 PDF" }).click();
  expect((await pdfDownload).suggestedFilename()).toMatch(/^捐獻紅單_一般捐獻_.*\.pdf$/);
  await card.locator("label.ant-radio-button-wrapper", { hasText: "自訂區間" }).click();
  await expect(card.getByText("請選擇起訖日期")).toBeVisible();
  await expect(card.getByRole("button", { name: /列印明細/ })).toBeDisabled();
});
