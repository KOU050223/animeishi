import React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import { useDeleteAccount } from "@mobile/features/me/useProfile";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";

const mockFeedbackPost = jest.fn();
const mockMeDelete = jest.fn();
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      "deletion-feedback": {
        $post: (...args: unknown[]) => mockFeedbackPost(...args),
      },
      $delete: (...args: unknown[]) => mockMeDelete(...args),
    },
  },
  apiFetch: () => jest.fn(),
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = createTestQueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFeedbackPost.mockResolvedValue({ ok: true });
  mockMeDelete.mockResolvedValue({ ok: true });
});

describe("useDeleteAccount", () => {
  it("フィードバックがあるときは POST を待ってから DELETE /me を呼ぶ", async () => {
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        reasons: ["hard_to_use"],
        freeText: "改善してほしい",
      });
    });

    expect(mockFeedbackPost).toHaveBeenCalledTimes(1);
    expect(mockMeDelete).toHaveBeenCalledTimes(1);
    expect(mockFeedbackPost.mock.invocationCallOrder[0]!).toBeLessThan(
      mockMeDelete.mock.invocationCallOrder[0]!,
    );
  });

  it("フィードバックが空なら POST せず DELETE /me だけ呼ぶ", async () => {
    const { result } = await renderHook(() => useDeleteAccount(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(undefined);
    });

    expect(mockFeedbackPost).not.toHaveBeenCalled();
    expect(mockMeDelete).toHaveBeenCalledTimes(1);
  });

  it("フィードバック POST が応答しなくてもタイムアウト後に DELETE /me を続行する", async () => {
    jest.useFakeTimers();
    try {
      mockFeedbackPost.mockReturnValueOnce(new Promise(() => {}));
      const { result } = await renderHook(() => useDeleteAccount(), {
        wrapper,
      });

      let done = false;
      const promise = result.current
        .mutateAsync({ reasons: ["other"] })
        .then(() => {
          done = true;
        });

      await act(async () => {
        await jest.advanceTimersByTimeAsync(3000);
        await promise;
      });

      expect(done).toBe(true);
      expect(mockMeDelete).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
