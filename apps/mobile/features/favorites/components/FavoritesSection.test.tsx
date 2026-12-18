import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { FavoritesSection } from "@mobile/features/favorites/components/FavoritesSection";
import { ApiRequestError } from "@mobile/lib/apiError";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockOpenWork = jest.fn();
jest.mock("@mobile/features/works/workDetailContext", () => ({
  useOpenWorkDetail: () => mockOpenWork,
}));

const mockRemoveMutateAsync = jest.fn();
const mockFetchNextPage = jest.fn();
let mockFavoritesData: {
  annictWorkId: number;
  title: string;
  titleKana: string | null;
  titleEn: string | null;
  seasonYear?: number | null;
  watchersCount?: number | null;
}[] = [];
let mockFavoritesLoading = false;
let mockFavoritesError = false;
const mockAlert = jest.fn();
const mockConfirm = jest.fn(
  (
    _title: string,
    _message: string,
    onConfirm: () => void,
    _options?: unknown,
  ) => onConfirm(),
);

jest.mock("@mobile/features/favorites/useFavorites", () => {
  const { sortFavorites } = jest.requireActual(
    "@mobile/features/favorites/favoritesSort",
  );
  const { matchesWorkSearchQuery } = jest.requireActual(
    "@mobile/features/watch-history/watchHistoryStats",
  );
  return {
    useFavoritesPages: (params?: {
      sort?: "addedAt" | "title" | "seasonYear" | "watchersCount";
      q?: string;
      limit?: number;
    }) => {
      const base = params?.q?.trim()
        ? mockFavoritesData.filter((item) =>
            matchesWorkSearchQuery(item, params.q!),
          )
        : mockFavoritesData;
      const sorted = sortFavorites(base, params?.sort ?? "addedAt");
      const limit = params?.limit ?? 30;
      const sliced = sorted.slice(0, limit);
      return {
        items: sliced,
        totalCount: sorted.length,
        allCount: mockFavoritesData.length,
        hasData:
          !mockFavoritesLoading &&
          (!mockFavoritesError || mockFavoritesData.length > 0),
        isLoading: mockFavoritesLoading,
        isError: mockFavoritesError,
        hasNextPage: sliced.length < sorted.length,
        isFetchingNextPage: false,
        fetchNextPage: mockFetchNextPage,
        refetch: jest.fn(),
      };
    },
    useRemoveFavorite: () => ({
      mutateAsync: (...args: unknown[]) => mockRemoveMutateAsync(...args),
    }),
  };
});

jest.mock("@mobile/lib/dialog", () => ({
  confirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: unknown,
  ) => mockConfirm(title, message, onConfirm, options),
  alert: (...args: unknown[]) => mockAlert(...args),
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockFavoritesLoading = false;
  mockFavoritesError = false;
  mockFavoritesData = [
    {
      annictWorkId: 1,
      title: "テスト作品",
      titleKana: null,
      titleEn: null,
      seasonYear: 2024,
      watchersCount: 100,
    },
  ];
  mockRemoveMutateAsync.mockReset();
  mockRemoveMutateAsync.mockResolvedValue(null);
});

describe("FavoritesSection", () => {
  it("初回取得中は一覧のスケルトンを表示する", async () => {
    mockFavoritesLoading = true;
    await render(<FavoritesSection />);

    expect(screen.getByTestId("list-loading-skeleton")).toBeTruthy();
  });

  it("再取得に失敗しても取得済みの推しを表示する", async () => {
    mockFavoritesError = true;
    await render(<FavoritesSection />);

    expect(screen.getByTestId("favorite-item-1")).toBeTruthy();
  });

  it("件数と作品リストへの入口を一覧先頭に出し、押すと作品リスト一覧へ遷移する（issue #349）", async () => {
    await render(<FavoritesSection />);
    expect(screen.getByTestId("favorites-count")).toHaveTextContent(
      "推し 1 作品",
    );
    await fireEvent.press(screen.getByTestId("favorites-open-work-lists"));

    expect(mockPush).toHaveBeenCalledWith("/work-lists");
  });

  it("ポスターを押すと作品詳細を開く", async () => {
    await render(<FavoritesSection />);
    await fireEvent.press(screen.getByTestId("favorite-item-1"));

    expect(mockOpenWork).toHaveBeenCalledWith(mockFavoritesData[0]);
  });

  it("ポスターを長押しすると確認ダイアログ経由で remove が呼ばれる", async () => {
    await render(<FavoritesSection />);
    await fireEvent(screen.getByTestId("favorite-item-1"), "longPress");

    expect(mockRemoveMutateAsync).toHaveBeenCalledWith(1);
  });

  it("解除に失敗したらダイアログで通知する", async () => {
    mockRemoveMutateAsync.mockRejectedValue(
      new ApiRequestError(500, "推しの解除に失敗しました"),
    );
    await render(<FavoritesSection />);
    await fireEvent(screen.getByTestId("favorite-item-1"), "longPress");

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "推しを解除できませんでした",
        "推しの解除に失敗しました",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
  });

  it("API エラー以外の失敗では技術メッセージを出さず固定文言に寄せる", async () => {
    mockRemoveMutateAsync.mockRejectedValue(
      new Error("Network request failed"),
    );
    await render(<FavoritesSection />);
    await fireEvent(screen.getByTestId("favorite-item-1"), "longPress");

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "推しを解除できませんでした",
        "推しの解除に失敗しました",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
  });

  it("並べ替えシートから放送年順・人気順に切り替えられる", async () => {
    mockFavoritesData = [
      {
        annictWorkId: 1,
        title: "旧作",
        titleKana: null,
        titleEn: null,
        seasonYear: 2008,
        watchersCount: 5000,
      },
      {
        annictWorkId: 2,
        title: "新作",
        titleKana: null,
        titleEn: null,
        seasonYear: 2026,
        watchersCount: 200,
      },
    ];
    await render(<FavoritesSection />);

    const renderedOrder = () =>
      screen
        .getAllByTestId(/^favorite-item-\d+$/)
        .map((node) => node.props.testID.replace("favorite-item-", ""));

    expect(renderedOrder()).toEqual(["1", "2"]);

    await fireEvent.press(screen.getByTestId("favorites-sort-button"));
    await fireEvent.press(screen.getByTestId("favorites-sort-seasonYear"));
    expect(renderedOrder()).toEqual(["2", "1"]);

    await fireEvent.press(screen.getByTestId("favorites-sort-button"));
    await fireEvent.press(screen.getByTestId("favorites-sort-watchersCount"));
    expect(renderedOrder()).toEqual(["1", "2"]);
  });

  it("30 件を超える推しは無限スクロールで次ページを取得する", async () => {
    mockFavoritesData = Array.from({ length: 45 }, (_, i) => ({
      annictWorkId: i + 1,
      title: `推し作品 ${i + 1}`,
      titleKana: null,
      titleEn: null,
    }));
    await render(<FavoritesSection />);

    expect(screen.getByTestId("favorites-count")).toHaveTextContent(
      "推し 45 作品",
    );
    expect(screen.getByTestId("favorites-list").props.data).toHaveLength(30);

    await fireEvent(screen.getByTestId("favorites-list"), "endReached");
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
  });
});
