import { act } from "react";
import { renderHook } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import { usePublicSettings } from "@mobile/features/me/usePublicSettings";
import { PROFILE_QUERY_KEY } from "@mobile/features/me/useProfile";
import { ApiRequestError } from "@mobile/lib/apiError";
import { loggedInUser } from "@mobile/test-utils/auth";
import { setMockClerkState } from "@mobile/__mocks__/@clerk/expo";

const mockVisibilityPut = jest.fn();
const mockApiFetch = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock("@mobile/lib/api", () => ({
  readOkJson: (res: { json(): Promise<unknown> }) => res.json(),
  apiClient: {
    me: {
      profile: {
        visibility: {
          $put: (...args: unknown[]) => mockVisibilityPut(...args),
        },
      },
    },
  },
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

const mockUseProfile = jest.fn(
  (): {
    data?:
      | { username: string; basicVisibility: "public" | "friends" }
      | undefined;
  } => ({
    data: { username: "testuser", basicVisibility: "public" },
  }),
);
jest.mock("@mobile/features/me/useProfile", () => ({
  useProfile: () => mockUseProfile(),
  PROFILE_QUERY_KEY: ["profile"],
}));

function createWrapper(client = createTestQueryClient()) {
  return function wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

const getToken = jest.fn(async () => "token_test");

beforeEach(() => {
  mockVisibilityPut.mockReset();
  mockVisibilityPut.mockResolvedValue({ ok: true, status: 200 });
  mockUseProfile.mockReturnValue({
    data: { username: "testuser", basicVisibility: "public" },
  });
  loggedInUser({ userId: "user_test" });
  setMockClerkState({ getToken });
});

describe("usePublicSettings", () => {
  it("基本情報が全体公開のとき profileVisibility は public を返す", async () => {
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    expect(q.result.current.profileVisibility).toBe("public");
  });

  it("基本情報が交換した相手だけのとき profileVisibility は private を返す", async () => {
    mockUseProfile.mockReturnValue({
      data: { username: "testuser", basicVisibility: "friends" },
    });
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    expect(q.result.current.profileVisibility).toBe("private");
  });

  it("未取得のときは公開扱いにする", async () => {
    mockUseProfile.mockReturnValue({ data: undefined });
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    expect(q.result.current.profileVisibility).toBe("public");
  });

  it("public への切り替えは基本情報を全体公開にする", async () => {
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await q.result.current.toggle("profile", "public");
    });
    expect(mockVisibilityPut).toHaveBeenCalledWith(
      { json: { basicVisibility: "public" } },
      { fetch: expect.any(Function) },
    );
  });

  it("private への切り替えは基本情報を交換した相手だけにする", async () => {
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await q.result.current.toggle("profile", "private");
    });
    expect(mockVisibilityPut).toHaveBeenCalledWith(
      { json: { basicVisibility: "friends" } },
      { fetch: expect.any(Function) },
    );
  });

  it("保存に成功するとプロフィールの取得クエリを無効化する", async () => {
    const client = createTestQueryClient();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await act(async () => {
      await q.result.current.toggle("profile", "private");
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: PROFILE_QUERY_KEY,
    });
  });

  it("更新が失敗したときエラーを投げる", async () => {
    mockVisibilityPut.mockRejectedValue(
      new ApiRequestError(500, "公開設定の更新に失敗しました"),
    );
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });
    await act(async () => {
      await expect(
        q.result.current.toggle("profile", "private"),
      ).rejects.toThrow("公開設定の更新に失敗しました");
    });
    expect(q.result.current.pendingKey).toBeNull();
  });

  it("保存中は pendingKey にキーが入り、連打しても再送しない", async () => {
    let release: (() => void) | undefined;
    mockVisibilityPut.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, status: 200 });
        }),
    );
    const q = await renderHook(() => usePublicSettings(), {
      wrapper: createWrapper(),
    });

    let first: Promise<void> | undefined;
    await act(async () => {
      first = q.result.current.toggle("profile", "private");
    });
    expect(q.result.current.pendingKey).toBe("profile");

    await act(async () => {
      await q.result.current.toggle("profile", "public");
    });
    expect(mockVisibilityPut).toHaveBeenCalledTimes(1);

    await act(async () => {
      release?.();
      await first;
    });
    expect(q.result.current.pendingKey).toBeNull();
  });
});
