import { escapeHtml } from "./printReport";

/**
 * 太歲燈牌：每個人一列，左邊一格姓名（一列），右邊一格兩列（歲數、出生年月日）。
 * 兩格各為 4 公分 × 1.8 公分。
 */
export interface TaisuiPlate {
  name: string;
  /** 國曆生日 YYYY-MM-DD；臨櫃香客沒有建檔就沒有 */
  birthDateSolar?: string | null;
}

export const PLATE_WIDTH_MM = 40;
export const PLATE_HEIGHT_MM = 18;

function parseIso(iso?: string | null): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return match ? { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) } : null;
}

/** 虛歲：以燈牆的年度計算（出生當年算 1 歲），例如 1967 年出生、2027 年 = 61 歲 */
export function nominalAge(birthIso: string | null | undefined, year: number): number | null {
  const b = parseIso(birthIso);
  return b ? year - b.y + 1 : null;
}

/** 民國生日：56年10月06日吉時 */
export function rocBirthText(birthIso?: string | null): string {
  const b = parseIso(birthIso);
  if (!b) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${b.y - 1911}年${pad(b.m)}月${pad(b.d)}日吉時`;
}

/** 名字長度不同，字級跟著縮，確保一列放得下（單位：公釐） */
export function nameFontMm(name: string, availableMm: number): number {
  return Math.min(11, availableMm / Math.max(name.length, 1));
}

/**
 * 版面仿照原本的太歲燈牌：左邊是紅色雙框的牌子（左側紅字「闔家平安」、右側紅字「元神光彩」，
 * 中間黑色大字姓名，字距拉開），右邊是黑色細框的表格格子，兩列置中：歲數、民國出生年月日。
 * `redText` 為 false 時只印黑色細框與姓名（用預先印好紅框的紙時使用）。
 */
export function buildTaisuiPlatesHtml(
  plates: TaisuiPlate[],
  opts: { year: number; redText: boolean; title?: string },
): string {
  const rows = plates
    .map((p) => {
      const age = nominalAge(p.birthDateSolar, opts.year);
      // 姓名可用寬度：紅字佔兩側各約 6mm；字距約 0.3 個字寬
      const fontMm = Math.min(10, (opts.redText ? 27 : 34) / (Math.max(p.name.length, 1) * 1.3));
      const red = opts.redText ? `<span class="red l">闔家平安</span><span class="red r">元神光彩</span>` : "";
      return `<div class="plate-row">
  <div class="cell name${opts.redText ? " framed" : ""}">${red}<span class="nm" style="font-size:${fontMm.toFixed(2)}mm">${escapeHtml(p.name)}</span></div>
  <div class="cell info"><div>${age == null ? "" : `${age} 歲`}</div><div>${escapeHtml(rocBirthText(p.birthDateSolar))}</div></div>
</div>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8" /><title>${escapeHtml(opts.title ?? "太歲燈牌")}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: "DFKai-SB", "標楷體", "KaiTi", "Microsoft JhengHei", serif; color: #000; }
  .plate-row { display: flex; width: ${PLATE_WIDTH_MM * 2}mm; height: ${PLATE_HEIGHT_MM}mm; page-break-inside: avoid; }
  .cell { width: ${PLATE_WIDTH_MM}mm; height: ${PLATE_HEIGHT_MM}mm; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; }
  .name { border: 0.3mm solid #000; }
  .name.framed { border: 0.7mm solid #b3121a; background: #fffdf5; }
  .name.framed::after { content: ""; position: absolute; inset: 0.8mm; border: 0.25mm solid #b3121a; pointer-events: none; }
  .nm { font-weight: bold; white-space: nowrap; line-height: 1; letter-spacing: 0.3em; margin-right: -0.3em; }
  .info { border: 0.3mm solid #000; flex-direction: column; font-size: 4.4mm; line-height: 1.6; font-weight: bold; text-align: center; }
  .name.framed { padding: 0 7mm; }
  .red { position: absolute; top: 50%; transform: translateY(-50%); writing-mode: vertical-rl; white-space: nowrap; color: #b3121a; font-weight: bold; line-height: 1.05; }
  .red.l { left: 2.4mm; font-size: 3.2mm; }
  .red.r { right: 2.4mm; font-size: 2.8mm; }
  @media screen { body { padding: 12px; } }
</style></head>
<body>${rows}</body></html>`;
}
