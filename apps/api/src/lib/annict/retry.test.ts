import { describe, it, expect, vi } from "vitest";
import {
  AnnictApiError,
  AnnictBudgetExhaustedError,
  AnnictNetworkError,
  annictFetch,
} from "@api/lib/annict/client";
import { withAnnictRetry } from "@api/lib/annict/retry";

const noSleep = () => Promise.resolve();

describe("withAnnictRetry", () => {
  it("1 回目で成功すればそのまま返す", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    await expect(withAnnictRetry(fn, { sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("429 はリトライして成功を返し、onRetry を呼ぶ", async () => {
    const onRetry = vi.fn();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new AnnictApiError("rate limited", 429))
      .mockResolvedValue("ok");
    await expect(
      withAnnictRetry(fn, { sleep: noSleep, onRetry }),
    ).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry.mock.calls[0]![0]).toBeInstanceOf(AnnictApiError);
    expect(onRetry.mock.calls[0]![1]).toBe(1);
  });

  it("5xx と通信失敗もリトライ対象にする", async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new AnnictApiError("upstream", 503))
      .mockRejectedValueOnce(new AnnictNetworkError("GraphQL", new Error("x")))
      .mockResolvedValue("ok");
    await expect(withAnnictRetry(fn, { sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("401 はリトライせず即座に投げる", async () => {
    const fn = vi.fn().mockRejectedValue(new AnnictApiError("unauth", 401));
    await expect(withAnnictRetry(fn, { sleep: noSleep })).rejects.toThrow(
      AnnictApiError,
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("リトライ上限を超えたら最後のエラーを投げる", async () => {
    const fn = vi.fn().mockRejectedValue(new AnnictApiError("rl", 429));
    await expect(
      withAnnictRetry(fn, { sleep: noSleep, maxAttempts: 2 }),
    ).rejects.toThrow(AnnictApiError);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("Annict 以外のエラーはリトライしない", async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError("bug"));
    await expect(withAnnictRetry(fn, { sleep: noSleep })).rejects.toThrow(
      TypeError,
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["own_budget", new AnnictBudgetExhaustedError("own_budget")],
    ["platform_limit", new AnnictBudgetExhaustedError("platform_limit")],
  ])("予算切れ（%s）はリトライしない", async (_reason, err) => {
    const fn = vi.fn().mockRejectedValue(err);
    await expect(withAnnictRetry(fn, { sleep: noSleep })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("annictFetch", () => {
  it("fetch の例外は通信失敗（kind=network）にする", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("connection reset"));
    await expect(
      annictFetch(fetchImpl, "https://example.test", {}, "GraphQL"),
    ).rejects.toMatchObject({ kind: "network" });
  });

  it("Workers のサブリクエスト上限は予算切れ（platform_limit）にする", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValue(new Error("Too many subrequests."));
    await expect(
      annictFetch(fetchImpl, "https://example.test", {}, "GraphQL"),
    ).rejects.toMatchObject({
      kind: "budget_exhausted",
      reason: "platform_limit",
    });
  });
});
