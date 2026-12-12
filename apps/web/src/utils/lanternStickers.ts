import { escapeHtml } from "./printReport";
import { nameFontMm, nominalAge, rocBirthText } from "./taisuiPlates";

/** 光明燈、文昌燈、發財燈貼紙：兩列，第一列「姓名＋歲數」、第二列出生年月日（紙張是預先印好紅字的黃色貼紙） */
export const STICKER_LANTERN_TYPES = ["光明燈", "文昌燈", "發財燈"] as const;
export const DEFAULT_STICKER_WIDTH_MM = 60;
export const DEFAULT_STICKER_HEIGHT_MM = 18;

export interface LanternSticker {
  name: string;
  birthDateSolar?: string | null;
}

export function stickerLines(s: LanternSticker, year: number): { first: string; second: string } {
  const age = nominalAge(s.birthDateSolar, year);
  return {
    first: age == null ? s.name : `${s.name}　${age}歲`,
    second: rocBirthText(s.birthDateSolar),
  };
}

export function buildLanternStickersHtml(
  stickers: LanternSticker[],
  opts: { year: number; widthMm: number; heightMm: number; title?: string },
): string {
  const { widthMm, heightMm } = opts;
  const cells = stickers
    .map((s) => {
      const { first, second } = stickerLines(s, opts.year);
      // 第一列字大一點；字太多時縮小，確保一列放得下；兩列加起來不超過貼紙高度
      const firstMm = Math.min(heightMm * 0.4, nameFontMm(first, widthMm - 4) * 0.9, (widthMm - 4) / Math.max(first.length, 1));
      const secondMm = Math.min(heightMm * 0.3, (widthMm - 4) / Math.max(second.length, 1));
      return `<div class="sticker"><div class="l1" style="font-size:${firstMm.toFixed(2)}mm">${escapeHtml(first)}</div><div class="l2" style="font-size:${secondMm.toFixed(2)}mm">${escapeHtml(second)}</div></div>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8" /><title>${escapeHtml(opts.title ?? "燈貼紙")}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "DFKai-SB", "標楷體", "KaiTi", "Microsoft JhengHei", serif; color: #000; }
  .sheet { display: flex; flex-wrap: wrap; align-content: flex-start; }
  .sticker { width: ${widthMm}mm; height: ${heightMm}mm; border: 0.3mm solid #000; display: flex; flex-direction: column; align-items: center; justify-content: center; page-break-inside: avoid; overflow: hidden; }
  .l1 { font-weight: bold; white-space: nowrap; line-height: 1.25; }
  .l2 { font-weight: bold; white-space: nowrap; line-height: 1.25; }
  @media screen { body { padding: 12px; } }
</style></head>
<body><div class="sheet">${cells}</div></body></html>`;
}
