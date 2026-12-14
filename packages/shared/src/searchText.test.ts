import { describe, expect, it } from "vitest";
import {
  asciiToFullwidth,
  hiraganaToKatakana,
  katakanaToHiragana,
  normalizeSearchText,
} from "./searchText";

describe("normalizeSearchText", () => {
  it("カタカナをひらがなにそろえる", () => {
    expect(normalizeSearchText("キントキ")).toBe("きんとき");
    expect(normalizeSearchText("ブルーロック")).toBe("ぶるーろっく");
  });

  it("半角カナを全角にしてからひらがなにそろえる", () => {
    expect(normalizeSearchText("ﾌﾞﾙｰﾛｯｸ")).toBe("ぶるーろっく");
  });

  it("全角英数字・記号を半角にそろえる", () => {
    expect(normalizeSearchText("Ｒｅ：ゼロ")).toBe("re:ぜろ");
    expect(normalizeSearchText("８６")).toBe("86");
    expect(normalizeSearchText("けいおん！")).toBe("けいおん!");
  });

  it("英字の大文字と小文字をそろえる", () => {
    expect(normalizeSearchText("KINTOKI")).toBe("kintoki");
    expect(normalizeSearchText("ＫＩＮＴＯＫＩ")).toBe("kintoki");
  });

  it("前後の空白を除き、全角を含む連続した空白を 1 つにまとめる", () => {
    expect(normalizeSearchText("　鬼滅の刃 　遊郭編  ")).toBe("鬼滅の刃 遊郭編");
  });

  it("漢字・長音記号・ひらがなはそのまま残す", () => {
    expect(normalizeSearchText("鬼滅の刃")).toBe("鬼滅の刃");
    expect(normalizeSearchText("ゆるきゃん")).toBe("ゆるきゃん");
  });

  it("表記の違う同じ検索語は同じ文字列になる", () => {
    const forms = ["きんとき", "キントキ", "ｷﾝﾄｷ"];
    expect(new Set(forms.map(normalizeSearchText)).size).toBe(1);
  });
});

describe("katakanaToHiragana", () => {
  it("ひらがなに対応のない ヷ・ヺ は変換しない", () => {
    expect(katakanaToHiragana("ヴァヷヺ")).toBe("ゔぁヷヺ");
  });
});

describe("hiraganaToKatakana", () => {
  it("ひらがなをカタカナにし、長音記号と漢字は変えない", () => {
    expect(hiraganaToKatakana("ぶるーろっく")).toBe("ブルーロック");
    expect(hiraganaToKatakana("ゆるきゃん△")).toBe("ユルキャン△");
    expect(hiraganaToKatakana("鬼滅の刃")).toBe("鬼滅ノ刃");
  });
});

describe("asciiToFullwidth", () => {
  it("ASCII の英数字・記号を全角にし、空白と日本語は変えない", () => {
    expect(asciiToFullwidth("けいおん! A 1")).toBe("けいおん！ Ａ １");
  });
});
