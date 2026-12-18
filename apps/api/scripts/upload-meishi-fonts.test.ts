import { describe, expect, it } from "vitest";
import {
  isValidFontBinary,
  parseArgs,
  parseGoogleFontsTtfUrls,
  resolveR2Target,
} from "./upload-meishi-fonts";

describe("upload-meishi-fonts", () => {
  it("引数を解釈する", () => {
    expect(parseArgs([])).toEqual({
      target: "production",
      dryRun: false,
      only: null,
      help: false,
    });
    expect(
      parseArgs([
        "--env",
        "preview",
        "--dry-run",
        "--only",
        "notoSansJp,kleeOne",
      ]),
    ).toEqual({
      target: "preview",
      dryRun: true,
      only: ["notoSansJp", "kleeOne"],
      help: false,
    });
    expect(parseArgs(["--local"])).toEqual({
      target: "local",
      dryRun: false,
      only: null,
      help: false,
    });
    expect(() => parseArgs(["--env", "staging"])).toThrow(/不明な --env/);
  });

  it("環境ごとの R2 バケットと wrangler フラグを返す", () => {
    expect(resolveR2Target("production")).toEqual({
      bucket: "animeishi-avatars",
      wranglerFlags: ["--remote", "--env", "production"],
    });
    expect(resolveR2Target("preview")).toEqual({
      bucket: "animeishi-avatars-preview",
      wranglerFlags: ["--remote", "--env", "preview"],
    });
    expect(resolveR2Target("local")).toEqual({
      bucket: "animeishi-avatars-local",
      wranglerFlags: ["--local"],
    });
  });

  it("Google Fonts CSS から各ウェイトの TTF URL を抽出する", () => {
    const css = `
@font-face {
  font-family: 'Klee One';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/kleeone/v12/regular.ttf) format('truetype');
}
@font-face {
  font-family: 'Klee One';
  font-style: normal;
  font-weight: 600;
  src: url(https://fonts.gstatic.com/s/kleeone/v12/semibold.ttf) format('truetype');
}`;
    const map = parseGoogleFontsTtfUrls(css);
    expect(map.get(400)).toBe(
      "https://fonts.gstatic.com/s/kleeone/v12/regular.ttf",
    );
    expect(map.get(600)).toBe(
      "https://fonts.gstatic.com/s/kleeone/v12/semibold.ttf",
    );
    expect(map.get(700)).toBeUndefined();
  });

  it("TrueType / OpenType バイナリの先頭署名を検証する", () => {
    expect(
      isValidFontBinary(
        new Uint8Array([
          0x00,
          0x01,
          0x00,
          0x00,
          ...Array.from({ length: 8 }, () => 0),
        ]),
      ),
    ).toBe(true);
    expect(
      isValidFontBinary(
        new Uint8Array([
          0x4f,
          0x54,
          0x54,
          0x4f,
          ...Array.from({ length: 8 }, () => 0),
        ]),
      ),
    ).toBe(true);
    expect(isValidFontBinary(new Uint8Array([0x3c, 0x68, 0x74, 0x6d]))).toBe(
      false,
    );
  });
});
