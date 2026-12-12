import { describe, expect, it } from "vitest";
import { buildTaisuiPlatesHtml, nameFontMm, nominalAge, rocBirthText } from "../src/utils/taisuiPlates";

describe("太歲燈牌", () => {
  it("虛歲以燈牆年度計算：1967 年出生、2027 年 = 61 歲", () => {
    expect(nominalAge("1967-10-06", 2027)).toBe(61);
    expect(nominalAge("1991-06-21", 2027)).toBe(37);
    expect(nominalAge(null, 2027)).toBeNull();
  });

  it("民國生日格式：56年10月06日吉時", () => {
    expect(rocBirthText("1967-10-06")).toBe("56年10月06日吉時");
    expect(rocBirthText("1991-06-21")).toBe("80年06月21日吉時");
    expect(rocBirthText(undefined)).toBe("");
  });

  it("名字越長字級越小，且不超過 11mm", () => {
    expect(nameFontMm("王", 34)).toBe(11);
    expect(nameFontMm("周寶惠", 34)).toBeLessThanOrEqual(11);
    expect(nameFontMm("歐陽小明華", 34) * 5).toBeLessThanOrEqual(34);
  });

  it("每個人一列：姓名格與歲數／生日格各 40mm × 18mm；姓名會跳脫 HTML", () => {
    const html = buildTaisuiPlatesHtml(
      [
        { name: "周寶惠", birthDateSolar: "1967-10-06" },
        { name: "<b>測</b>", birthDateSolar: null },
      ],
      { year: 2027, redText: false },
    );
    expect(html).toContain("width: 40mm; height: 18mm");
    expect(html).toContain("61 歲");
    expect(html).toContain("56年10月06日吉時");
    expect(html).toContain("&lt;b&gt;測&lt;/b&gt;");
    expect(html).not.toContain("闔家平安");
    expect(html.match(/class="plate-row"/g)).toHaveLength(2);
  });

  it("勾選印紅字才印闔家平安、元神光彩", () => {
    const html = buildTaisuiPlatesHtml([{ name: "周寶惠" }], { year: 2027, redText: true });
    expect(html).toContain("闔家平安");
    expect(html).toContain("元神光彩");
  });
});
