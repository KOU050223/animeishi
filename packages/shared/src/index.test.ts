import { describe, expect, it } from "vitest";
import { WORK_IMAGE_MAX_RETRY_ATTEMPT, WORK_IMAGE_RETRY_DELAYS_MS } from "./limits";
import { tierLabelTextColor } from "./tierLabel";

describe("tierLabelTextColor", () => {
  it("明るい背景には暗い文字色を返す", () => {
    expect(tierLabelTextColor("#ffffff")).toBe("#1f2937");
    expect(tierLabelTextColor("#fde047")).toBe("#1f2937");
  });

  it("暗い背景には白い文字色を返す", () => {
    expect(tierLabelTextColor("#000000")).toBe("#ffffff");
    expect(tierLabelTextColor("#1e293b")).toBe("#ffffff");
  });

  it("不正な色コードは暗い文字色にフォールバックする", () => {
    expect(tierLabelTextColor("invalid")).toBe("#1f2937");
  });
});

describe("limits", () => {
  it("画像リトライの上限回数は待機時間配列の長さと一致する", () => {
    expect(WORK_IMAGE_MAX_RETRY_ATTEMPT).toBe(WORK_IMAGE_RETRY_DELAYS_MS.length);
  });
});
