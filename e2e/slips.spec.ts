import { expect, test } from "@playwright/test";
import * as fs from "node:fs";
import { apiAs, chooseOption, futureDate, loginWithTemple, radioButton } from "./helpers";

/**
 * 捐獻紅單（活動詳情的捐款表勾選輸出）與祭改名條（資料列印勾選輸出）：
 * A4 橫式一頁 5 張，可預覽、輸出 Word 或 PDF。
 */
const SHOT_DIR = process.env.SLIP_SHOT_DIR;

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    window.print = () => undefined;
  });
});

test("活動詳情的捐款表：勾選 → 預覽 → 輸出 Word、PDF（捐獻紅單）", async ({ page, request }) => {
  const api = await apiAs(request, "director");
  const templeId = await api.templeId();
  const name = `紅單進香-${Date.now()}`;
  const ceremony = await api.post("/ceremony/ceremonies", {
    templeId,
    name,
    date: futureDate(),
    feeMode: "FREE_WILL",
    kind: "PILGRIMAGE",
    roomTypes: [{ name: "雙人房", capacity: 2, fee: 3000, roomCount: 5 }],
  });
  const payers: [string, number][] = [
    ["李張金英", 2000],
    ["呂秀蓮", 2000],
    ["蔡慧誼", 3000],
    ["廖承民", 10000],
    ["王文德", 10500],
    ["黃春平", 3000],
    ["歐陽小明華", 1200],
  ];
  for (const [walkInName, amount] of payers) {
    await api.post("/activities/submit", {
      donations: [{ templeId, walkInName, type: "PILGRIMAGE", amount, ceremonyId: ceremony.id }],
    });
  }

  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("建立活動", { exact: true }).click();
  await radioButton(page, /^進香$/).click();
  await page.locator(".ant-table-row", { hasText: name }).getByText(name, { exact: true }).click();
  const detail = page.locator(".ant-modal", { hasText: `活動詳情：${name}` });
  const card = detail.locator(".ant-card").filter({ has: page.locator(".ant-card-head-title", { hasText: "活動本身的捐款" }) });

  // 沒勾選時不能輸出
  await expect(card.getByText("請先在下方勾選要輸出的項目")).toBeVisible();
  await expect(card.getByRole("button", { name: "輸出 Word" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "輸出 PDF" })).toBeDisabled();
  await expect(card.getByRole("textbox", { name: "紅單標題" })).toHaveValue("進香捐獻");

  // 勾選全部 7 筆 → 2 頁
  await card.getByRole("button", { name: /^全\s?選$/ }).click();
  await expect(card.getByText("已勾選 7 張（A4 橫式 2 頁，一頁 5 張）")).toBeVisible();

  // 取消其中兩筆再勾回來：勾選是逐筆的
  await card.locator(".ant-table-row", { hasText: "呂秀蓮" }).getByRole("checkbox").uncheck();
  await expect(card.getByText("已勾選 6 張（A4 橫式 2 頁，一頁 5 張）")).toBeVisible();
  await card.locator(".ant-table-row", { hasText: "呂秀蓮" }).getByRole("checkbox").check();

  // 預覽
  await card.getByRole("button", { name: "預覽捐獻紅單" }).click();
  const preview = page.locator(".ant-modal", { hasText: "捐獻紅單預覽" });
  await expect(preview.locator("img")).toHaveCount(2);
  await expect(preview.locator("img").first()).toBeVisible();
  await page.waitForTimeout(600); // 等預覽視窗的開啟動畫結束
  if (SHOT_DIR) await preview.locator("img").first().screenshot({ path: `${SHOT_DIR}/donation-page1.png` });
  await preview.getByRole("button", { name: "Close" }).click();
  await expect(preview).toBeHidden();

  // PDF
  const pdfDownload = page.waitForEvent("download");
  await card.getByRole("button", { name: "輸出 PDF" }).click();
  const pdf = await pdfDownload;
  expect(pdf.suggestedFilename()).toBe(`捐獻紅單_${name}.pdf`);
  const pdfBytes = fs.readFileSync((await pdf.path())!);
  expect(pdfBytes.subarray(0, 4).toString()).toBe("%PDF");
  expect(pdfBytes.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(pdfBytes.toString("latin1"));
  expect(Number(box![1])).toBeCloseTo(841.89, 0); // A4 橫式：寬比高長
  expect(Number(box![2])).toBeCloseTo(595.28, 0);
  if (SHOT_DIR) fs.copyFileSync((await pdf.path())!, `${SHOT_DIR}/donation.pdf`);

  // Word
  const docxDownload = page.waitForEvent("download");
  await card.getByRole("button", { name: "輸出 Word" }).click();
  const docx = await docxDownload;
  expect(docx.suggestedFilename()).toBe(`捐獻紅單_${name}.docx`);
  const docxBytes = fs.readFileSync((await docx.path())!);
  expect(docxBytes.subarray(0, 2).toString()).toBe("PK");
  if (SHOT_DIR) fs.copyFileSync((await docx.path())!, `${SHOT_DIR}/donation.docx`);
});

test("資料列印的祭改名條：選祭改活動、勾選報名者 → 預覽 → 輸出 Word、PDF", async ({ page, request }) => {
  const api = await apiAs(request, "director");
  const templeId = await api.templeId();
  const stamp = Date.now();
  const name = `名條祭改-${stamp}`;
  const ceremony = await api.post("/ceremony/ceremonies", {
    templeId,
    name,
    date: "2027-03-01",
    feeMode: "FREE_WILL",
    kind: "JIGAI",
    morningCapacity: 10,
    afternoonCapacity: 10,
  });

  const mk = (n: string, body: Record<string, unknown>) =>
    api.post("/members", { householdAddress: String(body.householdAddress), name: n, gender: body.gender, birthDateSolar: body.birthDateSolar });
  const a = await mk(`名條甲${stamp % 1000}`, { householdAddress: "嘉義縣中埔鄉和美村中山路二段123巷4弄5號2樓", gender: "MALE", birthDateSolar: "1979-07-16" });
  const b = await mk(`名條乙${stamp % 1000}`, { householdAddress: "嘉義市東區興業西路10號", gender: "FEMALE", birthDateSolar: "1967-10-06" });
  await api.post("/activities/submit", {
    pendingCeremonyRegistrations: [
      { ceremonyId: ceremony.id, memberId: a.id, amount: 100, session: "AM" },
      { ceremonyId: ceremony.id, memberId: b.id, amount: 100, session: "AM" },
      { ceremonyId: ceremony.id, walkInName: "臨櫃丙", amount: 100, session: "AM" },
    ],
  });

  await loginWithTemple(page, "director");
  await page.locator(".ant-menu").getByText("資料列印", { exact: true }).click();
  const card = page.locator(".ant-card").filter({ has: page.locator(".ant-card-head-title", { hasText: "祭改名條" }) });
  await card.getByRole("combobox").click();
  await chooseOption(page, name);

  await expect(card.getByText("請先在下方勾選要輸出的項目")).toBeVisible();
  await card.getByRole("button", { name: /^全\s?選$/ }).click();
  await expect(card.getByText("已勾選 3 張（A4 橫式 1 頁，一頁 5 張）")).toBeVisible();
  await expect(card.locator(".ant-table-row", { hasText: `名條甲${stamp % 1000}` })).toContainText("68年07月16日吉時");

  await card.getByRole("button", { name: "預覽祭改名條" }).click();
  const preview = page.locator(".ant-modal", { hasText: "祭改名條預覽" });
  await expect(preview.locator("img")).toHaveCount(1);
  await expect(preview.locator("img").first()).toBeVisible();
  await page.waitForTimeout(600);
  if (SHOT_DIR) await preview.locator("img").first().screenshot({ path: `${SHOT_DIR}/jigai-page1.png` });
  await preview.getByRole("button", { name: "Close" }).click();
  await expect(preview).toBeHidden();

  const pdfDownload = page.waitForEvent("download");
  await card.getByRole("button", { name: "輸出 PDF" }).click();
  expect((await pdfDownload).suggestedFilename()).toBe(`祭改名條_${name}.pdf`);
  const docxDownload = page.waitForEvent("download");
  await card.getByRole("button", { name: "輸出 Word" }).click();
  const docx = await docxDownload;
  expect(docx.suggestedFilename()).toBe(`祭改名條_${name}.docx`);
  if (SHOT_DIR) fs.copyFileSync((await docx.path())!, `${SHOT_DIR}/jigai.docx`);
});
