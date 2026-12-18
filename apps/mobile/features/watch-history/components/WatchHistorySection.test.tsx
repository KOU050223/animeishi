import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { WatchHistorySection } from "@mobile/features/watch-history/components/WatchHistorySection";
import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import type { SeasonWatchingProgressItem } from "@mobile/features/watch-history/useSeasonWatchingProgress";
import { ApiRequestError } from "@mobile/lib/apiError";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

let mockAnalysisResult: {
  summary: string;
  epithet: string | null;
  recommendedGenres: string[];
} | null = null;
jest.mock("@mobile/features/analysis/useAnalysis", () => ({
  useAnalysis: () => ({
    data: { analysis: mockAnalysisResult },
  }),
}));

const mockUpsertMutateAsync = jest.fn();
const mockRemoveMutateAsync = jest.fn();
const mockFetchNextPage = jest.fn();
const mockRefetchIndex = jest.fn();
const mockRefetchPages = jest.fn();
const mockRefetchSummary = jest.fn();
let mockHistories: {
  annictWorkId: number;
  title: string;
  state: "WATCHING" | "WATCHED" | "ON_HOLD" | "STOP_WATCHING" | "WANNA_WATCH";
  seasonYear?: number | null;
  seasonName?: string | null;
  watchersCount?: number | null;
  genres?: string[] | null;
  updatedAt?: string;
}[] = [{ annictWorkId: 1, title: "テスト作品", state: "WATCHED" }];
let mockHistoryLoading = false;
let mockHistoryError = false;
let mockLoadedLimit = 30;
const mockLastPageParams = jest.fn();

jest.mock("@mobile/features/watch-history/useWatchHistory", () => {
  const { filterWatchHistory, sortWatchHistory, collectWatchHistoryDecades } =
    jest.requireActual("@mobile/features/watch-history/watchHistorySortFilter");
  const { computeWatchHistorySummary, matchesWorkSearchQuery } =
    jest.requireActual("@mobile/features/watch-history/watchHistoryStats");
  return {
    useWatchHistoryIndex: () => ({
      data:
        mockHistoryLoading || mockHistoryError
          ? undefined
          : { items: mockHistories },
      isLoading: mockHistoryLoading,
      isError: mockHistoryError,
      refetch: mockRefetchIndex,
    }),
    useWatchHistoryPages: (params?: {
      sort?: "updatedAt" | "seasonYear" | "watchersCount";
      states?: readonly string[];
      decade?: number | "unknown" | null;
      q?: string;
      limit?: number;
    }) => {
      mockLastPageParams(params);
      const base = params?.q?.trim()
        ? mockHistories.filter((h) => matchesWorkSearchQuery(h, params.q!))
        : mockHistories;
      const filtered = sortWatchHistory(
        filterWatchHistory(
          base.map((h) => ({
            ...h,
            seasonYear: h.seasonYear ?? null,
            seasonName: h.seasonName ?? null,
            watchersCount: h.watchersCount ?? null,
          })),
          {
            states: (params?.states ?? []) as never,
            decade: params?.decade ?? null,
          },
        ),
        params?.sort ?? "updatedAt",
      );
      const sliced = filtered.slice(0, mockLoadedLimit);
      return {
        items: sliced,
        totalCount: filtered.length,
        allCount: mockHistories.length,
        hasData:
          !mockHistoryLoading &&
          (!mockHistoryError || mockHistories.length > 0),
        isLoading: mockHistoryLoading,
        isError: mockHistoryError,
        hasNextPage: sliced.length < filtered.length,
        isFetchingNextPage: false,
        fetchNextPage: mockFetchNextPage,
        refetch: mockRefetchPages,
      };
    },
    useWatchHistorySummary: () => {
      const normalized = mockHistories.map((h) => ({
        ...h,
        seasonYear: h.seasonYear ?? null,
        seasonName: h.seasonName ?? null,
        watchersCount: h.watchersCount ?? null,
        genres: h.genres ?? null,
        updatedAt: h.updatedAt ?? "2026-01-01T00:00:00.000Z",
      }));
      const summary = computeWatchHistorySummary(normalized);
      return {
        data: {
          ...summary,
          decades: collectWatchHistoryDecades(normalized),
        },
        isLoading: false,
        isError: false,
        refetch: mockRefetchSummary,
      };
    },
    useUpsertWatchHistory: () => ({
      mutateAsync: (...args: unknown[]) => mockUpsertMutateAsync(...args),
    }),
    useDeleteWatchHistory: () => ({
      mutateAsync: (...args: unknown[]) => mockRemoveMutateAsync(...args),
    }),
    WATCH_STATUS_LABELS: {
      WATCHING: "視聴中",
      WATCHED: "視聴済",
      ON_HOLD: "一時停止",
      STOP_WATCHING: "断念",
      WANNA_WATCH: "視聴予定",
    },
  };
});

let mockProgressMap = new Map<number, SeasonWatchingProgressItem>();
const mockUseSeasonWatchingProgress = jest.fn(
  (_season: string, _enabled?: boolean) => ({
    byWorkId: mockProgressMap,
    refetch: jest.fn(),
  }),
);
jest.mock("@mobile/features/watch-history/useSeasonWatchingProgress", () => ({
  useSeasonWatchingProgress: (season: string, enabled?: boolean) =>
    mockUseSeasonWatchingProgress(season, enabled),
}));

let mockResponsiveLayout = {
  breakpoint: "sm" as "sm" | "md" | "lg",
  isTablet: false,
  isDesktop: false,
  showSidebar: false,
  windowWidth: 390,
  mainWidth: 390,
  contentWidth: 390,
};
jest.mock("@mobile/lib/responsive", () => ({
  useResponsiveLayout: () => mockResponsiveLayout,
}));

let mockFavoriteIds = new Set<number>();
const mockToggleFavorite = jest.fn();
jest.mock("@mobile/features/favorites/useFavorites", () => ({
  useFavoriteIds: () => mockFavoriteIds,
  useToggleFavorite: () => ({
    toggle: (annictWorkId: number) => mockToggleFavorite(annictWorkId),
    isPending: false,
  }),
}));

jest.mock("@mobile/features/works/components/AnimeWorkDetailSheet", () => {
  const ActualReact = jest.requireActual<typeof import("react")>("react");
  const { Pressable, Text } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    AnimeWorkDetailSheet: ({
      work,
      onOpenCharacterTierList,
    }: {
      work: { annictWorkId: number; title: string } | null;
      onOpenCharacterTierList: (work: {
        annictWorkId: number;
        title: string;
      }) => void;
    }) =>
      work
        ? ActualReact.createElement(
            ActualReact.Fragment,
            null,
            ActualReact.createElement(
              Text,
              { testID: "work-detail-sheet" },
              work.title,
            ),
            ActualReact.createElement(Pressable, {
              testID: "work-detail-open-tier",
              onPress: () => onOpenCharacterTierList(work),
            }),
          )
        : null,
  };
});

jest.mock("@mobile/features/annict", () => ({
  useAnnictConnection: () => ({ isConnected: true, isLoading: false }),
}));

const mockAlert = jest.fn();
const mockConfirm = jest.fn(
  (
    _title: string,
    _message: string,
    onConfirm: () => void,
    _options?: unknown,
  ) => onConfirm(),
);
jest.mock("@mobile/lib/dialog", () => ({
  confirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: unknown,
  ) => mockConfirm(title, message, onConfirm, options),
  alert: (...args: unknown[]) => mockAlert(...args),
}));
jest.mock("@mobile/features/annict/components/AnnictSoftGate", () => ({
  AnnictSoftGate: () => null,
}));
jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

function rejectedUpsertError(rolledBack: boolean) {
  const e = new ApiRequestError(
    500,
    "視聴履歴の更新に失敗しました",
  ) as ApiRequestError & { rolledBack?: boolean };
  e.rolledBack = rolledBack;
  return e;
}

async function pickStatus(annictWorkId: number, state: string) {
  await fireEvent.press(
    screen.getByTestId(`watch-history-status-${annictWorkId}`),
  );
  await fireEvent.press(
    screen.getByTestId(
      `watch-history-status-picker-${annictWorkId}-option-${state}`,
    ),
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockAnalysisResult = null;
  mockHistoryLoading = false;
  mockHistoryError = false;
  mockLoadedLimit = 30;
  mockHistories = [{ annictWorkId: 1, title: "テスト作品", state: "WATCHED" }];
  mockProgressMap = new Map();
  mockResponsiveLayout = {
    breakpoint: "sm",
    isTablet: false,
    isDesktop: false,
    showSidebar: false,
    windowWidth: 390,
    mainWidth: 390,
    contentWidth: 390,
  };
  mockFavoriteIds = new Set();
  mockUpsertMutateAsync.mockReset();
  mockRemoveMutateAsync.mockReset();
  mockToggleFavorite.mockReset();
  mockUpsertMutateAsync.mockImplementation(
    ({
      annictWorkId,
      data,
    }: {
      annictWorkId: number;
      data: { state: string };
    }) => {
      const item = mockHistories.find(
        (h) => (h as { annictWorkId: number }).annictWorkId === annictWorkId,
      ) as { state?: string } | undefined;
      if (item) item.state = data.state;
      return Promise.resolve({});
    },
  );
  mockRemoveMutateAsync.mockResolvedValue(null);
});

describe("WatchHistorySection", () => {
  it("初回取得中は一覧のスケルトンを表示する", async () => {
    mockHistoryLoading = true;
    await render(<WatchHistorySection />);

    expect(screen.getByTestId("list-loading-skeleton")).toBeTruthy();
  });

  it("再取得に失敗しても取得済みの視聴履歴を表示する", async () => {
    mockHistoryError = true;
    await render(<WatchHistorySection />);

    expect(screen.getByTestId("watch-history-item-1")).toBeTruthy();
  });

  describe("AI 視聴傾向分析カード", () => {
    it("一覧の先頭に AI 視聴傾向分析のカードを置き、押すと /analysis を開く", async () => {
      await render(<WatchHistorySection />);

      const list = within(screen.getByTestId("watch-history-list"));
      expect(list.getByText("あなたの視聴傾向")).toBeTruthy();
      expect(list.getByText("視聴履歴をもとに AI が好みを分析")).toBeTruthy();

      await fireEvent.press(list.getByTestId("watch-history-analysis-card"));
      expect(mockPush).toHaveBeenCalledWith("/analysis");
    });

    it("分析済みの場合は称号とおすすめジャンルをカードの副題に出す", async () => {
      mockAnalysisResult = {
        summary: "ファンタジー多め",
        epithet: "作画オタク",
        recommendedGenres: ["ファンタジー", "SF", "日常"],
      };
      await render(<WatchHistorySection />);

      expect(screen.getByText("作画オタク・ファンタジー / SF")).toBeTruthy();
    });
  });

  it("ピッカーでステータスを選ぶとその時点で保存され「元に戻す」トーストが出る", async () => {
    mockUpsertMutateAsync.mockReturnValue(new Promise(() => {}));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");

    expect(mockUpsertMutateAsync).toHaveBeenCalledWith({
      annictWorkId: 1,
      data: { state: "WATCHING" },
    });
    expect(
      screen.getByText("テスト作品を「視聴中」に変更しました"),
    ).toBeTruthy();
    expect(screen.getByTestId("watch-history-status-undo")).toBeTruthy();
  });

  it("「元に戻す」を押すと直前のステータスで保存し直してトーストが閉じる", async () => {
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");
    await fireEvent.press(screen.getByTestId("watch-history-status-undo"));

    expect(mockUpsertMutateAsync).toHaveBeenLastCalledWith({
      annictWorkId: 1,
      data: { state: "WATCHED" },
    });
    expect(screen.queryByTestId("watch-history-status-undo")).toBeNull();
  });

  it("現在と同じステータスを選んでも保存せずトーストも出さない", async () => {
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHED");

    expect(mockUpsertMutateAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId("watch-history-status-undo")).toBeNull();
  });

  it("トーストは一定時間で自動で消える", async () => {
    await render(<WatchHistorySection />);
    await pickStatus(1, "WATCHING");
    expect(screen.getByTestId("watch-history-status-undo")).toBeTruthy();

    await waitFor(
      () =>
        expect(screen.queryByTestId("watch-history-status-undo")).toBeNull(),
      { timeout: 6000 },
    );
  }, 10000);

  it("更新に失敗したらロールバックを知らせるダイアログを出す", async () => {
    mockUpsertMutateAsync.mockRejectedValue(rejectedUpsertError(true));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "更新できませんでした",
        "視聴ステータスを更新できませんでした。元の状態に戻しました。",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("watch-history-status-undo")).toBeNull(),
    );
  });

  it("前回の更新が pending 中でも次のステータス変更を発行できる", async () => {
    mockUpsertMutateAsync.mockReturnValue(new Promise(() => {}));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");
    await pickStatus(1, "ON_HOLD");

    expect(mockUpsertMutateAsync).toHaveBeenCalledTimes(2);
  });

  it("API エラー以外の失敗では技術メッセージを出さず固定文言に寄せる", async () => {
    mockUpsertMutateAsync.mockRejectedValue(
      new Error("Network request failed"),
    );
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");

    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));
    expect(mockAlert.mock.calls[0][1]).not.toContain("Network request failed");
  });

  it("表示中に起きた同種の失敗は閉じたあと件数でまとめて通知する", async () => {
    mockUpsertMutateAsync.mockRejectedValue(rejectedUpsertError(true));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));

    await pickStatus(1, "ON_HOLD");
    await pickStatus(1, "WANNA_WATCH");
    await waitFor(() => expect(mockUpsertMutateAsync).toHaveBeenCalledTimes(3));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockAlert).toHaveBeenCalledTimes(1);

    const options = mockAlert.mock.calls[0][2] as { onClose?: () => void };
    options.onClose?.();
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(2));
    expect(mockAlert.mock.calls[1][1]).toBe(
      "2件の視聴ステータス更新に失敗しました。",
    );
  });

  it("ダイアログを閉じた後の失敗では再度通知する", async () => {
    mockUpsertMutateAsync.mockRejectedValue(rejectedUpsertError(true));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));

    const options = mockAlert.mock.calls[0][2] as { onClose?: () => void };
    options.onClose?.();

    await pickStatus(1, "ON_HOLD");
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(2));
  });

  it("表示中の別種の失敗も捨てずに閉じたあと通知する", async () => {
    mockUpsertMutateAsync.mockRejectedValue(rejectedUpsertError(true));
    mockRemoveMutateAsync.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の削除に失敗しました"),
    );
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(1));

    await fireEvent.press(screen.getByTestId("watch-history-status-1"));
    await fireEvent.press(
      screen.getByTestId("watch-history-status-picker-1-clear"),
    );
    await waitFor(() => expect(mockRemoveMutateAsync).toHaveBeenCalledWith(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockAlert).toHaveBeenCalledTimes(1);

    const options = mockAlert.mock.calls[0][2] as { onClose?: () => void };
    options.onClose?.();
    await waitFor(() => expect(mockAlert).toHaveBeenCalledTimes(2));
    expect(mockAlert.mock.calls[1][0]).toBe("削除できませんでした");
  });

  it("巻き戻さなかった失敗は「元の状態に戻しました」とは言わない", async () => {
    mockUpsertMutateAsync.mockRejectedValue(rejectedUpsertError(false));
    await render(<WatchHistorySection />);

    await pickStatus(1, "WATCHING");

    await waitFor(() =>
      expect(mockAlert).toHaveBeenCalledWith(
        "更新できませんでした",
        "一部の更新に失敗しました。",
        expect.objectContaining({ okLabel: "OK" }),
      ),
    );
  });

  describe("作品詳細シート（issue #471）", () => {
    it("行を押すと作品詳細シートが対象作品で開く", async () => {
      await render(<WatchHistorySection />);
      expect(screen.queryByTestId("work-detail-sheet")).toBeNull();

      await fireEvent.press(screen.getByTestId("watch-history-detail-1"));

      expect(screen.getByTestId("work-detail-sheet")).toHaveTextContent(
        "テスト作品",
      );
    });

    it("詳細シートのキャラ Tier 表導線はアニメ一覧と同じ画面へ遷移する", async () => {
      await render(<WatchHistorySection />);
      await fireEvent.press(screen.getByTestId("watch-history-detail-1"));

      await fireEvent.press(screen.getByTestId("work-detail-open-tier"));

      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/tier-list",
        params: { kind: "character", workId: "1", workTitle: "テスト作品" },
      });
    });
  });

  describe("スクロール構成（issue #470）", () => {
    it("AI 視聴傾向カード・件数・ステータスチップは一覧のスクロール領域内にある", async () => {
      await render(<WatchHistorySection />);

      const list = within(screen.getByTestId("watch-history-list"));
      expect(list.getByTestId("watch-history-analysis-card")).toBeTruthy();
      expect(list.getByText("1 作品を記録")).toBeTruthy();
      expect(list.getByTestId("watch-history-status-chips")).toBeTruthy();
    });

    it("ソートを切り替えても一覧は再マウントされない", async () => {
      mockHistories = [
        { annictWorkId: 1, title: "旧作", state: "WATCHED", seasonYear: 1998 },
        { annictWorkId: 2, title: "新作", state: "WATCHED", seasonYear: 2025 },
      ];
      await render(<WatchHistorySection />);
      const list = screen.getByTestId("watch-history-list");

      await fireEvent.press(screen.getByTestId("watch-history-sort-button"));
      await fireEvent.press(
        screen.getByTestId("watch-history-sort-seasonYear"),
      );

      expect(screen.getByTestId("watch-history-list")).toBe(list);
    });
  });

  describe("ソート・ステータスチップ・放送年代（issue #345, #1015）", () => {
    beforeEach(() => {
      mockHistories = [
        {
          annictWorkId: 1,
          title: "旧作",
          state: "WATCHED",
          seasonYear: 1998,
          watchersCount: 10,
        },
        {
          annictWorkId: 2,
          title: "人気作",
          state: "WATCHING",
          seasonYear: 2024,
          watchersCount: 5000,
        },
        {
          annictWorkId: 3,
          title: "新作",
          state: "WANNA_WATCH",
          seasonYear: 2025,
          watchersCount: 100,
        },
      ];
    });

    const renderedOrder = () =>
      screen
        .getAllByTestId(/^watch-history-item-\d+$/)
        .map((node) => node.props.testID.replace("watch-history-item-", ""));

    it("並べ替えシートで放送年順・視聴者数順に並べ替わる", async () => {
      await render(<WatchHistorySection />);

      expect(renderedOrder()).toEqual(["1", "2", "3"]);

      await fireEvent.press(screen.getByTestId("watch-history-sort-button"));
      await fireEvent.press(
        screen.getByTestId("watch-history-sort-seasonYear"),
      );
      expect(renderedOrder()).toEqual(["3", "2", "1"]);

      await fireEvent.press(screen.getByTestId("watch-history-sort-button"));
      await fireEvent.press(
        screen.getByTestId("watch-history-sort-watchersCount"),
      );
      expect(renderedOrder()).toEqual(["2", "3", "1"]);
    });

    it("ステータスチップ行は Web で高さが潰れないよう flex の伸縮を無効にする", async () => {
      await render(<WatchHistorySection />);
      expect(screen.getByTestId("watch-history-status-chips")).toHaveStyle({
        flexGrow: 0,
        flexShrink: 0,
      });
    });

    it("ステータスチップは複数選択でき、「すべて」で解除できる", async () => {
      await render(<WatchHistorySection />);

      await fireEvent.press(
        screen.getByTestId("watch-history-status-chip-WATCHING"),
      );
      expect(renderedOrder()).toEqual(["2"]);
      expect(screen.getByText("1 / 3 作品を記録")).toBeTruthy();

      await fireEvent.press(
        screen.getByTestId("watch-history-status-chip-WANNA_WATCH"),
      );
      expect(renderedOrder()).toEqual(["2", "3"]);
      expect(screen.getByText("2 / 3 作品を記録")).toBeTruthy();

      await fireEvent.press(
        screen.getByTestId("watch-history-status-chip-all"),
      );
      expect(renderedOrder()).toEqual(["1", "2", "3"]);
    });

    it("放送年代シートで年代を選ぶと該当年代だけになる", async () => {
      await render(<WatchHistorySection />);

      await fireEvent.press(screen.getByTestId("watch-history-decade-button"));
      expect(screen.getByTestId("watch-history-decade-sheet")).toBeTruthy();
      await fireEvent.press(screen.getByLabelText("2020年代で絞り込む"));

      expect(renderedOrder()).toEqual(["2", "3"]);
    });

    it("絞り込み結果が 0 件のときは条件不一致のメッセージを出し、履歴なし案内は出さない", async () => {
      await render(<WatchHistorySection />);

      await fireEvent.press(
        screen.getByTestId("watch-history-status-chip-STOP_WATCHING"),
      );

      expect(screen.queryAllByTestId(/^watch-history-item-\d+$/)).toHaveLength(
        0,
      );
      expect(
        screen.getByText("絞り込み条件に一致する履歴がありません。"),
      ).toBeTruthy();
      expect(screen.queryByText(/アニメ一覧から追加してください/)).toBeNull();
    });

    it("30 件を超える履歴は無限スクロールで次ページを取得する", async () => {
      mockHistories = Array.from({ length: 45 }, (_, i) => ({
        annictWorkId: i + 1,
        title: `作品 ${i + 1}`,
        state: "WATCHED",
      }));
      await render(<WatchHistorySection />);

      expect(screen.getByTestId("watch-history-count")).toHaveTextContent(
        "45 作品を記録",
      );
      expect(screen.getByTestId("watch-history-list").props.data).toHaveLength(
        30,
      );

      await fireEvent(screen.getByTestId("watch-history-list"), "endReached");
      expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
    });
  });

  describe("PC テーブルの進み具合列（issue #1035）", () => {
    const { year, key } = currentSeason();
    const currentSeasonCode = `${year}-${key}`;

    function setDesktopLayout() {
      mockResponsiveLayout = {
        breakpoint: "lg",
        isTablet: true,
        isDesktop: true,
        showSidebar: true,
        windowWidth: 1280,
        mainWidth: 1040,
        contentWidth: 976,
      };
    }

    it("今期視聴中の作品は進み具合を表示し、それ以外と全話数 0 の作品は — にする", async () => {
      setDesktopLayout();
      mockHistories = [
        {
          annictWorkId: 101,
          title: "今期視聴中アニメ",
          state: "WATCHING",
          seasonYear: year,
          seasonName: currentSeasonCode,
        },
        {
          annictWorkId: 102,
          title: "今期エピソードなし",
          state: "WATCHING",
          seasonYear: year,
          seasonName: currentSeasonCode,
        },
        {
          annictWorkId: 103,
          title: "今期視聴済アニメ",
          state: "WATCHED",
          seasonYear: year,
          seasonName: currentSeasonCode,
        },
        {
          annictWorkId: 104,
          title: "過去作視聴中アニメ",
          state: "WATCHING",
          seasonYear: year - 1,
          seasonName: `${year - 1}-spring`,
        },
      ];
      mockProgressMap = new Map([
        [
          101,
          { annictWorkId: 101, watchedEpisodesCount: 10, episodesCount: 12 },
        ],
        [102, { annictWorkId: 102, watchedEpisodesCount: 0, episodesCount: 0 }],
      ]);

      await render(<WatchHistorySection />);

      expect(mockUseSeasonWatchingProgress).toHaveBeenCalledWith(
        currentSeasonCode,
        true,
      );
      expect(screen.getByText("進み具合")).toBeTruthy();
      expect(
        screen.getByTestId("watch-history-progress-101"),
      ).toHaveTextContent("10 / 12 話");
      expect(
        screen.getByTestId("watch-history-progress-102"),
      ).toHaveTextContent("—");
      expect(
        screen.getByTestId("watch-history-progress-103"),
      ).toHaveTextContent("—");
      expect(
        screen.getByTestId("watch-history-progress-104"),
      ).toHaveTextContent("—");
    });

    it("PC 幅でも今期視聴中の作品がなければ進捗クエリを有効化しない", async () => {
      setDesktopLayout();
      mockHistories = [
        {
          annictWorkId: 201,
          title: "過去作",
          state: "WATCHED",
          seasonYear: 2020,
          seasonName: "2020-spring",
        },
      ];

      await render(<WatchHistorySection />);

      expect(mockUseSeasonWatchingProgress).toHaveBeenCalledWith(
        currentSeasonCode,
        false,
      );
      expect(
        screen.getByTestId("watch-history-progress-201"),
      ).toHaveTextContent("—");
    });

    it("スマホ幅では進捗クエリを有効化せず進み具合列も出さない", async () => {
      mockHistories = [
        {
          annictWorkId: 301,
          title: "今期視聴中アニメ",
          state: "WATCHING",
          seasonYear: year,
          seasonName: currentSeasonCode,
        },
      ];
      mockProgressMap = new Map([
        [
          301,
          { annictWorkId: 301, watchedEpisodesCount: 5, episodesCount: 12 },
        ],
      ]);

      await render(<WatchHistorySection />);

      expect(mockUseSeasonWatchingProgress).toHaveBeenCalledWith(
        currentSeasonCode,
        false,
      );
      expect(screen.queryByText("進み具合")).toBeNull();
      expect(screen.queryByTestId("watch-history-progress-301")).toBeNull();
    });
  });
});
