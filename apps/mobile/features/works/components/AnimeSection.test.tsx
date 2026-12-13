import React from "react";
import { render } from "@testing-library/react-native";
import { AnimeSection } from "@mobile/features/works/components/AnimeSection";
import { ApiRequestError } from "@mobile/lib/apiError";

const mockAlert = jest.fn();
let capturedOnError: ((e: unknown) => void) | undefined;

jest.mock("@mobile/features/favorites/useFavorites", () => ({
  useFavoriteIds: () => new Set<number>(),
  useToggleFavorite: (
    _favoriteIds: Set<number>,
    options?: { onError?: (e: unknown) => void },
  ) => {
    capturedOnError = options?.onError;
    return { toggle: jest.fn(), isPending: false };
  },
}));

let mountCount = 0;
jest.mock("@mobile/features/works/components", () => ({
  AnimeListContent: () => {
    const ActualReact = require("react");
    ActualReact.useEffect(() => {
      mountCount += 1;
    }, []);
    return null;
  },
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
}));

beforeEach(async () => {
  jest.clearAllMocks();
  capturedOnError = undefined;
  mountCount = 0;
});

describe("AnimeSection", () => {
  it("推しトグルの失敗をダイアログで通知する", async () => {
    await render(<AnimeSection listResetKey="" />);

    capturedOnError?.(new ApiRequestError(500, "推しの登録に失敗しました"));

    expect(mockAlert).toHaveBeenCalledWith(
      "推しを更新できませんでした",
      "推しの登録に失敗しました",
      expect.objectContaining({ okLabel: "OK" }),
    );
  });

  it("API エラー以外の失敗では技術メッセージを出さず固定文言に寄せる", async () => {
    await render(<AnimeSection listResetKey="" />);

    capturedOnError?.(new Error("Network request failed"));

    expect(mockAlert).toHaveBeenCalledWith(
      "推しを更新できませんでした",
      "推しの更新に失敗しました",
      expect.objectContaining({ okLabel: "OK" }),
    );
  });

  it("listResetKey が変わると AnimeListContent をリマウントする（issue #535）", async () => {
    const { rerender } = await render(
      <AnimeSection initialSeason="2025-winter" listResetKey="a" />,
    );
    expect(mountCount).toBe(1);

    await rerender(
      <AnimeSection initialSeason="2025-winter" listResetKey="b" />,
    );
    expect(mountCount).toBe(2);

    await rerender(
      <AnimeSection initialSeason="2025-winter" listResetKey="b" />,
    );
    expect(mountCount).toBe(2);
  });
});
