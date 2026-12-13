import React from "react";
import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import type { QueryClient } from "@tanstack/react-query";
import { captureAnalyticsEvent } from "@mobile/lib/analytics/client";
import { ANNICT_FUNNEL_EVENT } from "@animeishi/observability";
import { ApiRequestError } from "@mobile/lib/apiError";
import { WATCH_HISTORY_QUERY_KEY } from "@mobile/features/watch-history/watchHistoryKey";
import { useAnnictTokenErrorPrompt } from "./tokenErrorPrompt";
import type { AnnictConnectResult } from "@mobile/features/annict";
import { loggedInUser, resetAuth } from "@mobile/test-utils/auth";
import { setMockClerkState } from "@mobile/__mocks__/@clerk/expo";

const mockConnect = jest.fn<
  Promise<AnnictConnectResult>,
  [{ surface?: string }?]
>();
const mockUseAnnictConnect = jest.fn();
const mockConfirm = jest.fn();
const mockAlert = jest.fn();

jest.mock("@mobile/features/annict/useAnnictConnect", () => ({
  useAnnictConnect: () => mockUseAnnictConnect(),
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

const loggedFunnelCalls = () =>
  jest
    .mocked(captureAnalyticsEvent)
    .mock.calls.map(([message, attributes]) => ({
      message,
      attributes,
    }));

const makeWrapper = (client: QueryClient) =>
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };

beforeEach(async () => {
  resetAuth();
  jest.clearAllMocks();
  loggedInUser({ userId: "user_test" });
  setMockClerkState({ getToken: async () => "test-token" });
  mockUseAnnictConnect.mockReturnValue({
    connect: mockConnect,
    disconnect: jest.fn(),
    isConnecting: false,
  });
});

describe("useAnnictTokenErrorPrompt", () => {
  it("トークン起因でないエラーは処理せず false を返す", async () => {
    const { result } = await renderHook(
      () => useAnnictTokenErrorPrompt("work_detail_sheet"),
      { wrapper: makeWrapper(createTestQueryClient()) },
    );

    expect(
      result.current(new ApiRequestError(500, "視聴履歴の更新に失敗しました")),
    ).toBe(false);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("annict_token_required で「連携する/あとで」の確認ダイアログを出し prompt_view を送る", async () => {
    const { result } = await renderHook(
      () => useAnnictTokenErrorPrompt("work_detail_sheet"),
      { wrapper: makeWrapper(createTestQueryClient()) },
    );

    expect(
      result.current(new ApiRequestError(401, "x", "annict_token_required")),
    ).toBe(true);
    expect(mockConfirm).toHaveBeenCalledWith(
      "Annict 連携が必要です",
      "Annict と連携すると視聴記録を残せます",
      expect.any(Function),
      { confirmLabel: "連携する", cancelLabel: "あとで" },
    );
    await waitFor(() =>
      expect(loggedFunnelCalls()).toContainEqual(
        expect.objectContaining({
          message: ANNICT_FUNNEL_EVENT,
          attributes: expect.objectContaining({
            "annict.step": "prompt_view",
            "annict.surface": "work_detail_sheet",
          }),
        }),
      ),
    );
    expect(mockConnect).not.toHaveBeenCalled();
  });

  it("「連携する」で cta_tap を送り surface 付きで連携フローを開始する", async () => {
    mockConnect.mockResolvedValueOnce({ status: "success" });
    const { result } = await renderHook(
      () => useAnnictTokenErrorPrompt("analysis"),
      { wrapper: makeWrapper(createTestQueryClient()) },
    );
    result.current(new ApiRequestError(401, "x", "annict_token_invalid"));

    const onConfirm = mockConfirm.mock.calls[0][2] as () => void;
    onConfirm();

    await waitFor(() => expect(mockConnect).toHaveBeenCalledTimes(1));
    expect(mockConnect).toHaveBeenCalledWith({ surface: "analysis" });
    expect(loggedFunnelCalls()).toContainEqual(
      expect.objectContaining({
        message: ANNICT_FUNNEL_EVENT,
        attributes: expect.objectContaining({
          "annict.step": "cta_tap",
          "annict.surface": "analysis",
        }),
      }),
    );
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("連携が成功したとき作品詳細と視聴履歴のクエリを無効化する", async () => {
    mockConnect.mockResolvedValueOnce({ status: "success" });
    const queryClient = createTestQueryClient();
    const invalidateSpy = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(
      () => useAnnictTokenErrorPrompt("work_detail_sheet"),
      { wrapper: makeWrapper(queryClient) },
    );
    result.current(new ApiRequestError(401, "x", "annict_token_required"));

    const onConfirm = mockConfirm.mock.calls[0][2] as () => void;
    onConfirm();

    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledTimes(2));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["works", "detail"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: WATCH_HISTORY_QUERY_KEY,
    });
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("連携が失敗で終わったときは失敗アラートを出す", async () => {
    mockConnect.mockResolvedValueOnce({
      status: "error",
      reason: "exchange_failed",
    });
    const { result } = await renderHook(
      () => useAnnictTokenErrorPrompt("work_detail_sheet"),
      { wrapper: makeWrapper(createTestQueryClient()) },
    );
    result.current(new ApiRequestError(401, "x", "annict_token_required"));

    const onConfirm = mockConfirm.mock.calls[0][2] as () => void;
    onConfirm();

    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));
    expect(mockAlert).toHaveBeenCalledWith(
      "Annict 連携に失敗しました",
      "Annict 連携に失敗しました。もう一度お試しください",
      { okLabel: "OK" },
    );
  });
});
