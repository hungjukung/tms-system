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

export function buildTaisuiPlatesHtml(
  plates: TaisuiPlate[],
  opts: { year: number; redText: boolean; title?: string },
): string {
  const rows = plates
    .map((p) => {
      const age = nominalAge(p.birthDateSolar, opts.year);
      const fontMm = nameFontMm(p.name, opts.redText ? 26 : 34);
      const red = opts.redText ? `<span class="red l">闔家平安</span><span class="red r">元神光彩</span>` : "";
      return `<div class="plate-row">
  <div class="cell name">${red}<span class="nm" style="font-size:${fontMm.toFixed(2)}mm">${escapeHtml(p.name)}</span></div>
  <div class="cell info"><div>${age == null ? "" : `${age} 歲`}</div><div>${escapeHtml(rocBirthText(p.birthDateSolar))}</div></div>
</div>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8" /><title>${escapeHtml(opts.title ?? "太歲燈牌")}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "DFKai-SB", "標楷體", "KaiTi", "Microsoft JhengHei", serif; color: #000; }
  .plate-row { display: flex; width: ${PLATE_WIDTH_MM * 2}mm; height: ${PLATE_HEIGHT_MM}mm; page-break-inside: avoid; }
  .cell { width: ${PLATE_WIDTH_MM}mm; height: ${PLATE_HEIGHT_MM}mm; border: 0.3mm solid #000; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; }
  .nm { font-weight: bold; white-space: nowrap; line-height: 1; }
  .info { flex-direction: column; justify-content: center; font-size: 4.2mm; line-height: 1.5; font-weight: bold; text-align: center; }
  .red { position: absolute; top: 1mm; bottom: 1mm; writing-mode: vertical-rl; color: #c00; font-size: 3mm; letter-spacing: 0.3mm; }
  .red.l { left: 1.2mm; } .red.r { right: 1.2mm; }
  @media screen { body { padding: 12px; } }
</style></head>
<body>${rows}</body></html>`;
}
