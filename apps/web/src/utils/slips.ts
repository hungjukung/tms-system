import {
  Document,
  HorizontalPositionRelativeFrom,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  TextWrappingType,
  VerticalPositionRelativeFrom,
} from "docx";
import jsPDF from "jspdf";
import { Gender } from "@tms/shared";
import { downloadBlob } from "./export";
import { nominalAge } from "./taisuiPlates";

/**
 * 捐獻紅單、祭改名條：A4 橫式一頁排 5 張直條（每張 59.4 × 210 公釐），
 * 文字由上往下、由右往左直書。版面先算成「繪圖指令」（單位：公釐，座標以每張條子的左上角為原點），
 * 再畫到畫布上，輸出成 PDF 或 Word（整頁圖片，列印時大小固定不跑版）。
 */

export const PAGE_W_MM = 297;
export const PAGE_H_MM = 210;
export const STRIPS_PER_PAGE = 5;
export const STRIP_W_MM = PAGE_W_MM / STRIPS_PER_PAGE;
export const STRIP_H_MM = PAGE_H_MM;

export type DrawCmd =
  | { t: "text"; text: string; x: number; y: number; size: number; bold?: boolean }
  | { t: "rect"; x: number; y: number; w: number; h: number; lw: number }
  | { t: "circle"; x: number; y: number; r: number; lw: number };

export type Strip = DrawCmd[];

// ───────────────────────────── 文字工具 ─────────────────────────────

const AMOUNT_DIGITS = "零壹貳參肆伍陸柒捌玖";

function amountSection(n: number): string {
  const units = ["", "拾", "佰", "仟"];
  let out = "";
  let zero = false;
  for (let i = 3; i >= 0; i--) {
    const d = Math.floor(n / 10 ** i) % 10;
    if (d === 0) {
      if (out) zero = true;
    } else {
      if (zero) {
        out += "零";
        zero = false;
      }
      out += AMOUNT_DIGITS[d] + units[i];
    }
  }
  return out;
}

/** 金額轉中文大寫（例如 3000 → 參仟、10500 → 壹萬零伍佰）；紅單上「新台幣 ○○ 元整」中間那段 */
export function chineseAmount(amount: number): string {
  const n = Math.floor(amount);
  if (!(n > 0)) return "零";
  const yi = Math.floor(n / 1e8);
  const wan = Math.floor((n % 1e8) / 1e4);
  const rest = n % 1e4;
  let out = "";
  if (yi) out += amountSection(yi) + "億";
  if (wan) out += (yi && wan < 1000 ? "零" : "") + amountSection(wan) + "萬";
  if (rest) out += ((yi || wan) && rest < 1000 ? "零" : "") + amountSection(rest);
  return out;
}

export interface AddressPart {
  value: string;
  unit: string;
}

const NUM = "[0-9０-９一二三四五六七八九十百]+";
const ADDRESS_RE = new RegExp(
  `^(?:(.+?)([縣市]))?(?:(.+?)([鄉鎮區]))?(?:(.+?)([村里]))?(?:(.+?)([路街]))?` +
    `(?:(${NUM})(段))?(?:(${NUM})(巷))?(?:(${NUM})(弄))?(?:(${NUM}(?:之${NUM})?)(號))?(?:(${NUM})(樓))?$`,
);

/**
 * 把台灣地址拆成「縣市／鄉鎮區／村里／路街／段／巷／弄／號／樓」。
 * 拆不乾淨（例如自由格式的地址）就回傳 null，由呼叫端整串直書。
 */
export function parseTwAddress(address: string | null | undefined): AddressPart[] | null {
  const s = (address ?? "").replace(/\s+/g, "");
  if (!s) return null;
  const m = ADDRESS_RE.exec(s);
  if (!m) return null;
  const parts: AddressPart[] = [];
  for (let i = 1; i < m.length; i += 2) {
    if (m[i] && m[i + 1]) parts.push({ value: m[i], unit: m[i + 1] });
  }
  return parts.length ? parts : null;
}

// ───────────────────────────── 版面工具 ─────────────────────────────

/** 一個字一個字由上往下排，字的中心在 (cx, top + pitch × (i + 0.5)) */
function vertical(text: string, cx: number, top: number, pitch: number, size: number, bold = false): DrawCmd[] {
  return Array.from(text).map((ch, i) => ({ t: "text", text: ch, x: cx, y: top + pitch * (i + 0.5), size, bold }));
}

interface FlowToken {
  text: string;
  /** v：一個字一列由上往下；h：整段橫寫在同一列（數字用） */
  orient: "v" | "h";
  /** 字距倍率 */
  k?: number;
  /** 與上一段的間距（公釐，會跟著整體縮放） */
  gap?: number;
  bold?: boolean;
}

/** 沿著一條直欄由上往下排一串文字；整體太長時等比例縮小，確保放得進去 */
function flowColumn(tokens: FlowToken[], cx: number, top: number, bottom: number, basePitch: number): DrawCmd[] {
  const rows = (t: FlowToken) => (t.orient === "v" ? Array.from(t.text).length || 1 : 1) * (t.k ?? 1);
  const total = tokens.reduce((sum, t) => sum + rows(t) * basePitch + (t.gap ?? 0), 0);
  const scale = Math.min(1, (bottom - top) / total);
  const out: DrawCmd[] = [];
  let y = top;
  for (const t of tokens) {
    const pitch = basePitch * (t.k ?? 1) * scale;
    y += (t.gap ?? 0) * scale;
    const size = pitch * 0.86;
    if (t.orient === "v") {
      out.push(...vertical(t.text, cx, y, pitch, size, t.bold));
      y += Array.from(t.text).length * pitch;
    } else {
      if (t.text) out.push({ t: "text", text: t.text, x: cx, y: y + pitch / 2, size: size * 0.95, bold: t.bold });
      y += pitch;
    }
  }
  return out;
}

// ───────────────────────────── 捐獻紅單 ─────────────────────────────

export interface DonationSlipData {
  payerName: string;
  amount: number;
}

/** 紅單：右邊框起來的標題、中間「信士＋姓名」、左邊「新台幣＋金額（大寫）＋元整」 */
export function layoutDonationSlip(data: DonationSlipData, title: string): Strip {
  const cmds: DrawCmd[] = [];

  // 右：標題（框起來）
  const heading = Array.from(title.trim() || "捐獻");
  const tPitch = Math.min(12, 50 / heading.length);
  const boxH = heading.length * tPitch + 12;
  cmds.push({ t: "rect", x: 43, y: 14, w: 13, h: boxH, lw: 0.5 });
  cmds.push(...vertical(heading.join(""), 49.5, 20, tPitch, Math.min(9.5, tPitch * 0.8), true));

  // 中：信士＋姓名（姓名占滿剩下的高度，字數少就放大）
  cmds.push(...vertical("信士", 27, 20, 10, 8));
  const name = Array.from(data.payerName.trim() || "　");
  const region = { top: 44, bottom: 192 };
  const pitch = Math.min(32, (region.bottom - region.top) / name.length);
  const start = region.top + (region.bottom - region.top - name.length * pitch) / 2;
  cmds.push(...vertical(name.join(""), 27, start, pitch, Math.min(24, pitch * 0.85), true));

  // 左：新台幣 ○○ 元整
  cmds.push(...vertical("新台幣", 9, 46, 8.5, 7));
  const amount = chineseAmount(data.amount);
  const aPitch = Math.min(8.5, 80 / Array.from(amount).length);
  cmds.push(...vertical(amount, 9, 82, aPitch, Math.min(7.5, aPitch * 0.88), true));
  cmds.push(...vertical("元整", 9, 168, 8.5, 7));
  return cmds;
}

// ───────────────────────────── 祭改名條 ─────────────────────────────

export interface JigaiSlipData {
  name: string;
  gender?: Gender | null;
  /** 國曆生日 YYYY-MM-DD */
  birthDateSolar?: string | null;
  address?: string | null;
  /** 算虛歲用的年度（活動日期所在的年） */
  year: number;
}

/**
 * 祭改名條：右欄「善信 男／女、姓名、年齡、生於 ○年○月○日吉時」，左欄「住址：縣市、鄉鎮區、村里、路街、段、巷、弄、號、樓」。
 * 性別圈起來；沒有資料的欄位留白（可以手寫）。
 */
export function layoutJigaiSlip(data: JigaiSlipData): Strip {
  const cmds: DrawCmd[] = [];
  const RC = 41;
  const LC = 17;

  // 右欄表頭：善信、男／女
  cmds.push({ t: "text", text: "善", x: RC + 5, y: 17, size: 6.5 }, { t: "text", text: "信", x: RC - 5, y: 17, size: 6.5 });
  cmds.push({ t: "text", text: "男", x: RC + 5, y: 26, size: 6.5 }, { t: "text", text: "女", x: RC - 5, y: 26, size: 6.5 });
  if (data.gender === Gender.MALE) cmds.push({ t: "circle", x: RC + 5, y: 26, r: 4.2, lw: 0.35 });
  if (data.gender === Gender.FEMALE) cmds.push({ t: "circle", x: RC - 5, y: 26, r: 4.2, lw: 0.35 });

  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data.birthDateSolar ?? "");
  const age = nominalAge(data.birthDateSolar, data.year);
  const num = (v: number | string | undefined) => (v === undefined ? "" : String(v));
  const right: FlowToken[] = [
    { text: "姓名", orient: "v" },
    { text: data.name, orient: "v", k: 1.5, gap: 2, bold: true },
    { text: "年齡", orient: "v", gap: 5 },
    { text: num(age ?? undefined), orient: "h", gap: 1 },
    { text: "歲", orient: "v" },
    { text: "生於", orient: "v", gap: 5 },
    { text: m ? num(Number(m[1]) - 1911) : "", orient: "h", gap: 1 },
    { text: "年", orient: "v" },
    { text: m ? num(Number(m[2])) : "", orient: "h" },
    { text: "月", orient: "v" },
    { text: m ? num(Number(m[3])) : "", orient: "h" },
    { text: "日", orient: "v" },
    { text: m ? "吉" : "", orient: "v", k: m ? 1 : 1 },
    { text: "時", orient: "v" },
  ];
  // 沒有生日時「吉」不印，但仍保留一列空白
  const rightTokens = right.map((t) => (t.text === "" && t.orient === "v" ? { ...t, text: "　" } : t));
  cmds.push(...flowColumn(rightTokens, RC, 36, 200, 7.5));

  // 左欄：住址
  const left: FlowToken[] = [{ text: "住址", orient: "v" }];
  const parts = parseTwAddress(data.address);
  if (parts) {
    parts.forEach((p, i) => {
      const isNumber = /^[0-9０-９]/.test(p.value);
      left.push({ text: p.value, orient: isNumber ? "h" : "v", gap: i === 0 ? 3 : 1.5, bold: true });
      left.push({ text: p.unit, orient: "v" });
    });
  } else if (data.address?.trim()) {
    left.push({ text: data.address.trim(), orient: "v", gap: 3, bold: true });
  }
  cmds.push(...flowColumn(left, LC, 14, 200, 7.5));
  return cmds;
}

// ───────────────────────────── 畫到畫布 ─────────────────────────────

const FONT_FAMILY = `"DFKai-SB", "標楷體", "BiauKai", "Kaiti TC", "KaiTi", "Noto Serif CJK TC", "PMingLiU", serif`;

/** 把條子排成頁：每頁 5 張，最後一頁不足的留白 */
export function paginate<T>(items: T[], perPage = STRIPS_PER_PAGE): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

export function drawPage(canvas: HTMLCanvasElement, strips: Strip[], dpi: number, cutLines = true) {
  const scale = dpi / 25.4;
  canvas.width = Math.round(PAGE_W_MM * scale);
  canvas.height = Math.round(PAGE_H_MM * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000000";
  ctx.strokeStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  strips.forEach((strip, i) => {
    ctx.save();
    ctx.translate(i * STRIP_W_MM * scale, 0);
    ctx.scale(scale, scale);
    for (const c of strip) {
      if (c.t === "text") {
        ctx.font = `${c.bold ? "bold " : ""}${c.size}px ${FONT_FAMILY}`;
        ctx.fillText(c.text, c.x, c.y);
      } else if (c.t === "rect") {
        ctx.lineWidth = c.lw;
        ctx.strokeRect(c.x, c.y, c.w, c.h);
      } else {
        ctx.lineWidth = c.lw;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  });

  if (cutLines) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.strokeStyle = "#999999";
    ctx.lineWidth = 0.2;
    ctx.setLineDash([2, 2]);
    for (let i = 1; i < STRIPS_PER_PAGE; i++) {
      ctx.beginPath();
      ctx.moveTo(i * STRIP_W_MM, 0);
      ctx.lineTo(i * STRIP_W_MM, PAGE_H_MM);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function renderPages(strips: Strip[], dpi: number): HTMLCanvasElement[] {
  return paginate(strips).map((pageStrips) => {
    const canvas = document.createElement("canvas");
    drawPage(canvas, pageStrips, dpi);
    return canvas;
  });
}

/** 預覽用：每頁一張低解析度圖片 */
export function previewPages(strips: Strip[]): string[] {
  return renderPages(strips, 60).map((c) => c.toDataURL("image/png"));
}

// ───────────────────────────── 輸出 PDF／Word ─────────────────────────────

const PRINT_DPI = 300;

export function exportSlipsPdf(filename: string, strips: Strip[]) {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  renderPages(strips, PRINT_DPI).forEach((canvas, i) => {
    if (i > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, PAGE_W_MM, PAGE_H_MM);
  });
  pdf.save(filename);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const bin = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Word：每頁一張 A4 橫式整頁圖片（浮動在頁面左上角、邊界為 0），印出來的大小跟 PDF 完全一樣 */
export async function exportSlipsDocx(filename: string, strips: Strip[]) {
  const PX_PER_MM = 96 / 25.4;
  const sections = renderPages(strips, 200).map((canvas) => ({
    properties: {
      page: {
        size: { orientation: PageOrientation.LANDSCAPE, width: 11906, height: 16838 },
        margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 },
      },
    },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            type: "png",
            data: dataUrlToBytes(canvas.toDataURL("image/png")),
            transformation: { width: PAGE_W_MM * PX_PER_MM, height: PAGE_H_MM * PX_PER_MM },
            floating: {
              horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
              verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
              wrap: { type: TextWrappingType.NONE },
              behindDocument: true,
              allowOverlap: true,
            },
          }),
        ],
      }),
    ],
  }));
  const doc = new Document({ sections });
  downloadBlob(await Packer.toBlob(doc), filename);
}
