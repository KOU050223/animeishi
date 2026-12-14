import { describe, expect, it } from "vitest";
import { isUpdateRequired } from "./version";

describe("isUpdateRequired", () => {
  it("最低版を下回るときだけ更新を求める", () => {
    expect(isUpdateRequired("1.0.0", "1.0.1")).toBe(true);
    expect(isUpdateRequired("1.9.9", "2.0.0")).toBe(true);
    expect(isUpdateRequired("1.2.0", "1.10.0")).toBe(true);
    expect(isUpdateRequired("1.0.1", "1.0.1")).toBe(false);
    expect(isUpdateRequired("1.10.0", "1.2.0")).toBe(false);
    expect(isUpdateRequired("2.0.0", "1.9.9")).toBe(false);
  });

  it("最低版が未設定なら更新を求めない", () => {
    expect(isUpdateRequired("0.0.1", null)).toBe(false);
  });

  it("版が読めないときは更新を求めない", () => {
    expect(isUpdateRequired("unknown", "1.0.0")).toBe(false);
    expect(isUpdateRequired("1.0", "1.0.0")).toBe(false);
    expect(isUpdateRequired("1.0.0", "latest")).toBe(false);
    expect(isUpdateRequired("1.0.0", "02.0.0")).toBe(false);
  });
});
