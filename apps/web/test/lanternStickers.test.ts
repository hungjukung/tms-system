import { describe, expect, it } from "vitest";
import { buildLanternStickersHtml, stickerLines } from "../src/utils/lanternStickers";

describe("光明燈／文昌燈／發財燈貼紙", () => {
  it("第一列姓名＋歲數、第二列民國出生年月日", () => {
    expect(stickerLines({ name: "胡誼蓉", birthDateSolar: "1991-06-21" }, 2027)).toEqual({
      first: "胡誼蓉　37歲",
      second: "80年06月21日吉時",
    });
  });

  it("沒有生日只印姓名", () => {
    expect(stickerLines({ name: "臨櫃甲" }, 2027)).toEqual({ first: "臨櫃甲", second: "" });
  });

  it("貼紙尺寸可調，姓名跳脫 HTML", () => {
    const html = buildLanternStickersHtml([{ name: "<i>王</i>", birthDateSolar: "1967-10-06" }], {
      year: 2027,
      widthMm: 70,
      heightMm: 20,
    });
    expect(html).toContain("width: 70mm; height: 20mm");
    expect(html).toContain("&lt;i&gt;王&lt;/i&gt;");
    expect(html.match(/class="sticker"/g)).toHaveLength(1);
  });
});
