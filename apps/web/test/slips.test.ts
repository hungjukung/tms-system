import { describe, expect, it } from "vitest";
import { Gender } from "@tms/shared";
import {
  chineseAmount,
  layoutDonationSlip,
  layoutJigaiSlip,
  paginate,
  parseTwAddress,
  STRIP_H_MM,
  STRIP_W_MM,
  Strip,
} from "../src/utils/slips";

const glyphs = (strip: Strip) => strip.filter((c) => c.t === "text").map((c) => (c as { text: string }).text);

describe("金額大寫", () => {
  it.each([
    [3000, "參仟"],
    [2000, "貳仟"],
    [10000, "壹萬"],
    [10500, "壹萬零伍佰"],
    [12, "壹拾貳"],
    [10, "壹拾"],
    [2500, "貳仟伍佰"],
    [20300, "貳萬零參佰"],
    [100000, "壹拾萬"],
    [1020, "壹仟零貳拾"],
    [100000001, "壹億零壹"],
  ])("%i → %s", (n, text) => expect(chineseAmount(n)).toBe(text));
});

describe("台灣地址拆解", () => {
  it("縣市、鄉鎮區、村里、路街、段巷弄號樓", () => {
    expect(parseTwAddress("嘉義縣中埔鄉和美村中山路二段123巷4弄5號2樓")).toEqual([
      { value: "嘉義", unit: "縣" },
      { value: "中埔", unit: "鄉" },
      { value: "和美", unit: "村" },
      { value: "中山", unit: "路" },
      { value: "二", unit: "段" },
      { value: "123", unit: "巷" },
      { value: "4", unit: "弄" },
      { value: "5", unit: "號" },
      { value: "2", unit: "樓" },
    ]);
  });

  it("沒有縣市、有「之」門牌", () => {
    expect(parseTwAddress("中埔鄉和美村1之2號")).toEqual([
      { value: "中埔", unit: "鄉" },
      { value: "和美", unit: "村" },
      { value: "1之2", unit: "號" },
    ]);
  });

  it("空白或自由格式拆不乾淨就回傳 null", () => {
    expect(parseTwAddress("")).toBeNull();
    expect(parseTwAddress(null)).toBeNull();
    expect(parseTwAddress("王小明的家")).toBeNull();
  });
});

describe("捐獻紅單版面", () => {
  it("有標題框、信士、姓名、新台幣、大寫金額、元整，全部在條子範圍內", () => {
    const strip = layoutDonationSlip({ payerName: "李張金英", amount: 2000 }, "進香捐獻");
    expect(glyphs(strip).join("")).toBe("進香捐獻信士李張金英新台幣貳仟元整");
    expect(strip.filter((c) => c.t === "rect")).toHaveLength(1);
    for (const c of strip) {
      if (c.t === "text") {
        expect(c.x).toBeGreaterThan(0);
        expect(c.x).toBeLessThan(STRIP_W_MM);
        expect(c.y).toBeGreaterThan(0);
        expect(c.y).toBeLessThan(STRIP_H_MM);
      }
    }
  });

  it("名字越短字越大，長名字縮小到放得下", () => {
    const size = (name: string) => (layoutDonationSlip({ payerName: name, amount: 1 }, "捐獻").find((c) => c.t === "text" && c.text === name[0]) as { size: number }).size;
    expect(size("王明")).toBeGreaterThan(size("歐陽小明華安"));
  });

  it("標題可自訂", () => {
    expect(glyphs(layoutDonationSlip({ payerName: "王", amount: 100 }, "安太歲捐獻")).slice(0, 5).join("")).toBe("安太歲捐獻");
  });
});

describe("祭改名條版面", () => {
  const base = { name: "王小明", gender: Gender.MALE, birthDateSolar: "1979-07-16", address: "嘉義縣中埔鄉和美村中山路5號", year: 2027 };

  it("男生圈男；帶出虛歲、民國生日、住址分段", () => {
    const strip = layoutJigaiSlip(base);
    const text = glyphs(strip);
    expect(text.join("")).toContain("王小明");
    expect(text).toContain("49"); // 2027 − 1979 + 1
    expect(text).toContain("68"); // 民國年
    expect(text).toContain("7");
    expect(text).toContain("16");
    expect(text.join("")).toContain("嘉義縣中埔鄉和美村中山路");
    const circles = strip.filter((c) => c.t === "circle") as { x: number }[];
    expect(circles).toHaveLength(1);
    const male = strip.find((c) => c.t === "text" && c.text === "男") as { x: number };
    expect(circles[0].x).toBe(male.x);
  });

  it("女生圈女；沒有性別就不圈", () => {
    const female = layoutJigaiSlip({ ...base, gender: Gender.FEMALE });
    const circle = female.find((c) => c.t === "circle") as { x: number };
    const woman = female.find((c) => c.t === "text" && c.text === "女") as { x: number };
    expect(circle.x).toBe(woman.x);
    expect(layoutJigaiSlip({ ...base, gender: Gender.UNKNOWN }).some((c) => c.t === "circle")).toBe(false);
  });

  it("沒有生日與地址：只印姓名與欄位名稱，數字與住址留白", () => {
    const text = glyphs(layoutJigaiSlip({ name: "臨櫃甲", year: 2027 })).join("");
    expect(text).toContain("臨櫃甲");
    expect(text).not.toMatch(/\d/);
    expect(text).not.toContain("吉");
  });

  it("地址拆不開就整串直書", () => {
    expect(glyphs(layoutJigaiSlip({ ...base, address: "王小明的家" })).join("")).toContain("王小明的家");
  });

  it("每個字都在條子範圍內", () => {
    for (const c of layoutJigaiSlip({ ...base, address: "嘉義縣中埔鄉和美村中山路二段123巷4弄5號2樓" })) {
      if (c.t === "text") {
        expect(c.y).toBeGreaterThan(0);
        expect(c.y).toBeLessThan(STRIP_H_MM);
      }
    }
  });
});

describe("分頁", () => {
  it("一頁 5 張", () => {
    expect(paginate([1, 2, 3, 4, 5, 6, 7]).map((p) => p.length)).toEqual([5, 2]);
    expect(paginate([])).toEqual([]);
  });
});
