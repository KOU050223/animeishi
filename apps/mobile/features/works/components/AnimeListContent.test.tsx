import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native";
import { loggedInUser } from "@mobile/test-utils/auth";
import { AnimeListContent } from "./AnimeListContent";
import { currentSeason } from "@mobile/components/anime-list/animeListUtils";
import { ApiRequestError } from "@mobile/lib/apiError";
import { featureFlags } from "@mobile/lib/featureFlags";
import {
  removeWatchMutation,
  resetWatchMutations,
} from "@mobile/test-utils/mockWatchHistoryMutations";

const mockPush = jest.fn();
const mockMutateAsync = jest.fn();
const mockDeleteAsync = jest.fn();
let mockAnnictConnection = { isConnected: true, isLoading: false };
const mockUseSortedAnimeList = jest.fn(
  (data: unknown, _sortKey: unknown, _sortOrder: unknown) => data ?? [],
);
const mockFetchNextPage = jest.fn();
const mockUseAnimeList = jest.fn(
  (_query: unknown, _season: unknown, _options: unknown) => ({
    data: [WORK],
    isLoading: false,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    refetch: jest.fn(),
    error: null as unknown,
    canBrowseWorks: true,
    isAccessLoading: false,
    isSeason: true,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: mockFetchNextPage,
  }),
);

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@mobile/features/works/useAnimeList", () => ({
  useAnimeList: (query: unknown, season: unknown, options: unknown) =>
    mockUseAnimeList(query, season, options),
  usePrefetchSeasonWorks: jest.fn(),
  useSortedAnimeList: (data: unknown, sortKey: unknown, sortOrder: unknown) =>
    mockUseSortedAnimeList(data, sortKey, sortOrder),
}));

jest.mock("@mobile/features/works/useWorkDetail", () => ({
  useWorkDetail: () => ({
    data:
      mockDetailState === undefined
        ? undefined
        : {
            work: {
              ...WORK,
              state: mockDetailState,
              titleRo: null,
              media: "TV",
              episodesCount: 12,
              noEpisodes: false,
              watchersCount: 0,
              reviewsCount: 0,
              satisfactionRate: null,
              officialSiteUrl: null,
              officialSiteUrlEn: null,
              wikipediaUrl: null,
              wikipediaUrlEn: null,
              twitterUsername: null,
              twitterHashtag: null,
              staffs: [],
              casts: [],
            },
          },
    dataUpdatedAt: mockDetailUpdatedAt,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  WORK_DETAIL_QUERY_KEY: ["works", "detail"],
  workDetailQueryKey: (userId: string, annictWorkId: number) => [
    "works",
    "detail",
    userId,
    annictWorkId,
  ],
}));

jest.mock("@mobile/features/work-ratings/useWorkRating", () => ({
  useWorkRating: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useUpsertWorkRating: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useDeleteWorkRating: () => ({ mutateAsync: jest.fn(), isPending: false }),
  WORK_RATING_LABELS: { bad: "イマイチ", good: "良い", great: "最高" },
}));

jest.mock("@mobile/features/works/useWorkEpisodes", () => ({
  useWorkEpisodes: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useRecordEpisode: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useUnrecordEpisode: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

let mockWatchHistory: { annictWorkId: number; state: string }[] | undefined;
let mockWatchHistoryUpdatedAt = 0;
let mockWatchHistoryIsLoading = false;
let mockWatchHistoryIsError = false;
const mockRefetchWatchHistory = jest.fn();
let mockDetailState: string | null | undefined;
let mockDetailUpdatedAt = 0;

jest.mock("@mobile/features/watch-history/useWatchHistory", () => {
  const mutations = jest.requireActual(
    "@mobile/test-utils/mockWatchHistoryMutations",
  );
  return {
    useWatchHistoryIndex: () => ({
      data: mockWatchHistory ? { items: mockWatchHistory } : undefined,
      dataUpdatedAt: mockWatchHistoryUpdatedAt,
      isLoading: mockWatchHistoryIsLoading,
      isError: mockWatchHistoryIsError,
      refetch: mockRefetchWatchHistory,
    }),
    useUpsertWatchHistory: () => ({
      mutateAsync: (variables: { annictWorkId: number; data: unknown }) =>
        mutations.registerWatchMutation({
          variables,
          context: {
            previousState: mockWatchHistory?.find(
              (item) => item.annictWorkId === variables.annictWorkId,
            )?.state,
          },
          request: mockMutateAsync(variables),
        }),
      isPending: false,
    }),
    useDeleteWatchHistory: () => ({
      mutateAsync: (annictWorkId: number) =>
        mutations.registerWatchMutation({
          variables: annictWorkId,
          context: {
            previousItem: mockWatchHistory?.find(
              (item) => item.annictWorkId === annictWorkId,
            ),
            index: 0,
          },
          request: mockDeleteAsync(annictWorkId),
        }),
      isPending: false,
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

jest.mock("@tanstack/react-query", () => {
  const mutations = jest.requireActual(
    "@mobile/test-utils/mockWatchHistoryMutations",
  );
  return {
    ...jest.requireActual("@tanstack/react-query"),
    useQueryClient: () => ({
      invalidateQueries: jest.fn(() => Promise.resolve()),
    }),
    useMutationState: mutations.selectWatchMutations,
  };
});

jest.mock("@mobile/lib/events", () => ({
  trackEvent: jest.fn(),
}));

const mockPromptAnnictTokenError = jest.fn();
jest.mock("@mobile/features/annict", () => ({
  useAnnictConnection: () => mockAnnictConnection,
  useAnnictConnect: () => ({
    connect: jest.fn(),
    disconnect: jest.fn(),
    isConnecting: false,
  }),
  useAnnictFunnel: () => jest.fn(),
  useAnnictTokenErrorPrompt: () => mockPromptAnnictTokenError,
  annictErrorKey: jest.requireActual("@mobile/features/annict/errorMessages")
    .annictErrorKey,
  ...jest.requireActual("@mobile/features/annict/apiErrorCodes"),
}));

jest.mock("@mobile/features/work-lists/useWorkLists", () => ({
  useWorkListsContaining: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useAddWorkToWorkList: () => ({ mutate: jest.fn(), isPending: false }),
  useSaveWorkList: () => ({ mutate: jest.fn(), isPending: false }),
}));

const WORK = {
  annictWorkId: 42,
  nodeId: "n42",
  state: null,
  title: "テストアニメ",
  titleKana: null,
  titleEn: "Hidden English Title",
  seasonName: "2026-spring",
  seasonYear: 2026,
  imageUrl: null,
  resolvedImageUrl: null,
  hostedImageUrl: "https://api.example/images/works/42",
  malAnimeId: null,
};

const contentElement = (
  props: {
    favoriteIds?: Set<number>;
    toggleFavorite?: jest.Mock;
    initialQuery?: string;
    initialSeason?: string;
  } = {},
) => (
  <AnimeListContent
    favoriteIds={props.favoriteIds ?? new Set()}
    toggleFavorite={props.toggleFavorite ?? jest.fn()}
    isToggling={false}
    initialQuery={props.initialQuery}
    initialSeason={props.initialSeason}
  />
);

const lastSort = () => {
  const call = mockUseSortedAnimeList.mock.calls.at(-1);
  return { sortKey: call?.[1], sortOrder: call?.[2] };
};

describe("AnimeListContent", () => {
  beforeEach(async () => {
    loggedInUser();
    Object.defineProperty(featureFlags, "characterTierList", { value: true });
    jest.clearAllMocks();
    mockMutateAsync.mockResolvedValue({});
    mockWatchHistory = undefined;
    mockWatchHistoryUpdatedAt = 0;
    mockWatchHistoryIsLoading = false;
    mockWatchHistoryIsError = false;
    mockDetailState = undefined;
    mockDetailUpdatedAt = 0;
    mockAnnictConnection = { isConnected: true, isLoading: false };
    mockDeleteAsync.mockResolvedValue({});
    mockPromptAnnictTokenError.mockReturnValue(false);
    resetWatchMutations();
  });

  it.each([
    ["WATCHING", "視聴中"],
    ["WANNA_WATCH", "視聴予定"],
    ["WATCHED", "視聴済"],
    ["ON_HOLD", "一時停止"],
    ["STOP_WATCHING", "断念"],
  ] as const)("%s のカードには状態つきのピルを出す", async (state, label) => {
    mockWatchHistory = [{ annictWorkId: 42, state }];
    await render(contentElement());

    expect(
      screen.getByLabelText(
        `テストアニメの視聴ステータス：${label}。タップで変更`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(`テストアニメ（${label}）の詳細を開く`),
    ).toBeTruthy();
    expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();
  });

  it("視聴履歴が無いカードには未設定ピルを出す", async () => {
    await render(contentElement());

    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：未設定。タップで変更",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("テストアニメの詳細を開く")).toBeTruthy();
  });

  it("視聴履歴の読み込み中は未設定と断定せず、押せないスケルトンを出す", async () => {
    mockWatchHistoryIsLoading = true;
    await render(contentElement());

    expect(
      screen.getByLabelText("テストアニメの視聴ステータスを読み込んでいます"),
    ).toBeTruthy();
    expect(screen.queryByText("未設定")).toBeNull();
  });

  it("視聴履歴の取得に失敗したら再読み込みピルを出し、押すと取り直す", async () => {
    mockWatchHistoryIsError = true;
    await render(contentElement());

    expect(screen.queryByText("未設定")).toBeNull();
    await fireEvent.press(
      screen.getByLabelText(
        "テストアニメの視聴ステータスを読み込めませんでした。タップで再読み込み",
      ),
    );

    expect(mockRefetchWatchHistory).toHaveBeenCalledTimes(1);
  });

  it("ピルは本文のメタ行に置き、放送時期を右に並べてラベルを省略しない", async () => {
    mockWatchHistory = [{ annictWorkId: 42, state: "WANNA_WATCH" }];
    await render(contentElement());

    const row = screen.getByTestId("anime-item-status-row-42");
    expect(within(row).getByTestId("anime-item-status-42")).toBeTruthy();
    expect(within(row).getByText("2026年春")).toBeTruthy();
    expect(
      within(row).getByText("視聴予定").props.numberOfLines,
    ).toBeUndefined();
  });

  it("ピルから選んだステータスを保存し、選んだ時点でピルが変わる", async () => {
    let resolveUpsert: (value: unknown) => void = () => {};
    mockMutateAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(
      screen.getByTestId("anime-status-picker-42-option-WATCHED"),
    );

    expect(mockMutateAsync).toHaveBeenCalledWith({
      annictWorkId: 42,
      data: { state: "WATCHED" },
    });
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：視聴済。タップで変更",
      ),
    ).toBeTruthy();
    await act(async () => {
      resolveUpsert({});
    });
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：視聴済。タップで変更",
      ),
    ).toBeTruthy();
  });

  it("視聴済の保存に成功したときだけカードの中央に判子を出す", async () => {
    jest.useFakeTimers();
    try {
      let resolveUpsert: (value: unknown) => void = () => {};
      mockMutateAsync.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUpsert = resolve;
          }),
      );
      mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
      await render(contentElement());

      await fireEvent.press(screen.getByTestId("anime-item-status-42"));
      await fireEvent.press(
        screen.getByTestId("anime-status-picker-42-option-WATCHED"),
      );
      expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();

      await act(async () => {
        resolveUpsert({});
      });
      expect(screen.getByTestId("anime-item-watched-stamp-42")).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(600));
      expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("すでに視聴済の作品で視聴済を選び直しても判子を出さない", async () => {
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHED" }];
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(
      screen.getByTestId("anime-status-picker-42-option-WATCHED"),
    );
    await act(async () => {});

    expect(mockMutateAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();
  });

  it("視聴済以外の保存成功と保存失敗では判子を出さない", async () => {
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(
      screen.getByTestId("anime-status-picker-42-option-ON_HOLD"),
    );
    await act(async () => {});
    expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();

    mockMutateAsync.mockRejectedValueOnce(new Error("save failed"));
    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(
      screen.getByTestId("anime-status-picker-42-option-WATCHED"),
    );
    await act(async () => {});
    expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();
  });

  it("保存中に作品詳細シートを開いても一覧と同じステータスを表示する", async () => {
    let resolveUpsert: (value: unknown) => void = () => {};
    mockMutateAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(
      screen.getByTestId("anime-status-picker-42-option-WATCHED"),
    );
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：視聴済。タップで変更",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("anime-item-42"));

    expect(screen.getByTestId("anime-work-detail-sheet")).toBeTruthy();
    expect(
      screen.getByTestId("work-detail-status-WATCHED").props.accessibilityState
        ?.selected,
    ).toBe(true);
    expect(
      screen.getByTestId("work-detail-status-WATCHING").props.accessibilityState
        ?.selected,
    ).toBe(false);
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存中…",
    );

    await act(async () => {
      resolveUpsert({});
    });
  });

  it("一覧で視聴済を保存中に詳細シートを開いても、詳細シートには判子を出さず一覧側だけに出す", async () => {
    jest.useFakeTimers();
    try {
      let resolveUpsert: (value: unknown) => void = () => {};
      mockMutateAsync.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUpsert = resolve;
          }),
      );
      mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
      mockDetailState = "WATCHING";
      await render(contentElement());

      await fireEvent.press(screen.getByTestId("anime-item-status-42"));
      await fireEvent.press(
        screen.getByTestId("anime-status-picker-42-option-WATCHED"),
      );
      await fireEvent.press(screen.getByTestId("anime-item-42"));
      expect(screen.getByTestId("status-save-feedback").props.children).toBe(
        "保存中…",
      );

      await act(async () => {
        resolveUpsert({});
      });
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
      expect(screen.getByTestId("anime-item-watched-stamp-42")).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(600));
      expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("詳細シートで視聴済を保存しても一覧カードには判子を出さない", async () => {
    jest.useFakeTimers();
    try {
      let resolveUpsert: (value: unknown) => void = () => {};
      mockMutateAsync.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveUpsert = resolve;
          }),
      );
      mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
      mockDetailState = "WATCHING";
      await render(contentElement());

      await fireEvent.press(screen.getByTestId("anime-item-42"));
      await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
      expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();

      await act(async () => {
        resolveUpsert({});
      });
      expect(screen.getByTestId("work-detail-watched-stamp")).toBeTruthy();
      expect(screen.queryByTestId("anime-item-watched-stamp-42")).toBeNull();

      await act(async () => jest.advanceTimersByTime(600));
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("詳細で元に戻して閉じたあとは一覧に古い楽観値を出さない", async () => {
    let resolveDelete: (value: unknown) => void = () => {};
    let resolveUpsert: (value: unknown) => void = () => {};
    mockDeleteAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    mockMutateAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHED" }];
    mockWatchHistoryUpdatedAt = 0;
    const view = await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(screen.getByTestId("anime-status-picker-42-clear"));
    await act(async () => {
      resolveDelete({});
    });
    mockWatchHistory = [];
    mockWatchHistoryUpdatedAt = 11;
    mockDetailState = null;
    mockDetailUpdatedAt = 11;

    await fireEvent.press(screen.getByTestId("anime-item-42"));
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    await act(async () => {
      resolveUpsert({});
    });
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHED" }];
    mockWatchHistoryUpdatedAt = 21;
    mockDetailState = "WATCHED";
    mockDetailUpdatedAt = 21;
    await fireEvent.press(
      screen.getByTestId("work-detail-character-tier-list"),
    );
    // 詳細シートを閉じると詳細側の observer は外れ、成功済み mutation は
    // GC で cache から落ちる。ここでは GC 後の状態を再現する。
    removeWatchMutation(2);
    await view.rerender(contentElement());

    expect(screen.queryByTestId("anime-work-detail-sheet")).toBeNull();
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：視聴済。タップで変更",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByLabelText(
        "テストアニメの視聴ステータス：未設定。タップで変更",
      ),
    ).toBeNull();
  });

  it("ピルの選択 UI からステータスを外すと削除が呼ばれる", async () => {
    let resolveDelete: (value: unknown) => void = () => {};
    mockDeleteAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    mockWatchHistory = [{ annictWorkId: 42, state: "WATCHING" }];
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(screen.getByTestId("anime-status-picker-42-clear"));

    expect(mockDeleteAsync).toHaveBeenCalledWith(42);
    expect(mockMutateAsync).not.toHaveBeenCalled();
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：未設定。タップで変更",
      ),
    ).toBeTruthy();
    await act(async () => {
      resolveDelete({});
    });
    expect(
      screen.getByLabelText(
        "テストアニメの視聴ステータス：未設定。タップで変更",
      ),
    ).toBeTruthy();
  });

  it("履歴の読み込み前でもステータスを外す操作を送る", async () => {
    mockWatchHistory = undefined;
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));
    await fireEvent.press(screen.getByTestId("anime-status-picker-42-clear"));

    expect(mockDeleteAsync).toHaveBeenCalledWith(42);
  });

  it("Annict 未連携ではピルのタップで連携案内を出し、選択 UI を開かない", async () => {
    mockAnnictConnection = { isConnected: false, isLoading: false };
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-status-42"));

    expect(screen.getByTestId("anime-status-soft-gate-42")).toBeTruthy();
    expect(
      screen.queryByTestId("anime-status-picker-42-option-WATCHED"),
    ).toBeNull();
  });

  it("初期表示は人気順（watchersCount 降順）で並べる（issue #376）", async () => {
    await render(contentElement());

    expect(lastSort()).toEqual({ sortKey: "watchersCount", sortOrder: "desc" });
    expect(screen.getByTestId("anime-sort-button")).toHaveTextContent("人気順");
  });

  it("検索遷移（?q= → initialQuery）で開いても既定ソートは人気順のまま", async () => {
    await render(contentElement({ initialQuery: "進撃" }));

    expect(lastSort()).toEqual({ sortKey: "watchersCount", sortOrder: "desc" });
  });

  it("シーズン一覧遷移（?season= → initialSeason）で指定シーズンに絞って開く（issue #535）", async () => {
    await render(contentElement({ initialSeason: "2025-winter" }));

    expect(mockUseAnimeList).toHaveBeenCalledWith("", "2025-winter", {
      fetchAllPages: false,
    });
    expect(screen.getByTestId("anime-season-button")).toHaveTextContent(
      "2025年 冬",
    );
  });

  it("initialSeason が年だけならその年の通年に絞って開く（issue #535）", async () => {
    await render(contentElement({ initialSeason: "2025" }));

    expect(mockUseAnimeList).toHaveBeenCalledWith("", "2025", {
      fetchAllPages: false,
    });
    expect(screen.getByTestId("anime-season-button")).toHaveTextContent(
      "2025年",
    );
  });

  it("initialSeason で開いたあともシーズン選択シートから変更できる", async () => {
    await render(contentElement({ initialSeason: "2025-winter" }));

    await fireEvent.press(screen.getByTestId("anime-season-button"));
    await fireEvent.press(screen.getByTestId("season-filter-season-summer"));

    expect(mockUseAnimeList).toHaveBeenCalledWith("", "2025-summer", {
      fetchAllPages: false,
    });
  });

  it("initialSeason が不正な形式なら今期に倒す", async () => {
    const { key: currentKey } = currentSeason();
    await render(contentElement({ initialSeason: "spring-2025" }));

    await fireEvent.press(screen.getByTestId("anime-season-button"));
    expect(
      screen.getByTestId(`season-filter-season-${currentKey}`).props
        .accessibilityState?.selected,
    ).toBe(true);
  });

  it("シーズン表示の件数と今期の Tier 表リンクを表示する", async () => {
    await render(contentElement({ initialSeason: "2025-winter" }));

    expect(screen.getByTestId("anime-list-count")).toHaveTextContent("1 作品");
    expect(screen.getByTestId("open-tier-list")).toHaveTextContent(
      "今期の Tier 表",
    );
  });

  it("絞り込みシートを開くボタンは選択状態ではなく適用件数を名前で伝える", async () => {
    await render(contentElement({ initialSeason: "2025-winter" }));

    const inactiveButton = screen.getByTestId("anime-filter-button");
    expect(inactiveButton.props.accessibilityState?.selected).toBeUndefined();
    expect(inactiveButton.props.accessibilityLabel).toBe(
      "メディア・ジャンルで絞り込む",
    );

    await fireEvent.press(inactiveButton);
    await fireEvent.press(screen.getByTestId("anime-filter-media-TV"));

    const activeButton = screen.getByTestId("anime-filter-button");
    expect(activeButton.props.accessibilityState?.selected).toBeUndefined();
    expect(activeButton.props.accessibilityLabel).toBe(
      "メディア・ジャンルで絞り込む（1件適用中）",
    );
  });

  it("絞り込み中は「絞り込み後 / 全件 作品」で出す", async () => {
    await render(contentElement({ initialSeason: "2025-winter" }));

    await fireEvent.press(screen.getByTestId("anime-filter-button"));
    await fireEvent.press(screen.getByTestId("anime-filter-media-TV"));

    expect(screen.getByTestId("anime-list-count")).toHaveTextContent(
      "0 / 1 作品",
    );
  });

  it("検索中はシーズンチップを隠し、Tier リンクは「Tier 表」になる", async () => {
    await render(contentElement({ initialQuery: "進撃" }));

    expect(screen.queryByTestId("anime-season-button")).toBeNull();
    expect(screen.getByTestId("anime-list-count")).toHaveTextContent("1 作品");
    expect(screen.getByTestId("open-tier-list")).toHaveTextContent("Tier 表");
  });

  it("並べ替えシートに「人気」の注記を出し、キー選択で昇降順・ソートキーを切り替える", async () => {
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-sort-button"));
    expect(screen.getByText("「人気」は Annict の視聴者数順です")).toBeTruthy();

    await fireEvent.press(
      screen.getByTestId("anime-sort-option-watchersCount"),
    );
    expect(lastSort()).toEqual({ sortKey: "watchersCount", sortOrder: "asc" });

    await fireEvent.press(screen.getByTestId("anime-sort-button"));
    await fireEvent.press(screen.getByTestId("anime-sort-option-title"));
    expect(lastSort()).toEqual({ sortKey: "title", sortOrder: "asc" });
  });

  it("次ページがあるとき末尾到達で fetchNextPage を呼び、読み込み中・失敗時のフッターを表示する", async () => {
    mockUseAnimeList.mockReturnValue({
      data: [WORK],
      isLoading: false,
      isError: false,
      isFetching: false,
      isPlaceholderData: false,
      refetch: jest.fn(),
      error: null,
      canBrowseWorks: true,
      isAccessLoading: false,
      isSeason: false,
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      fetchNextPage: mockFetchNextPage,
    });
    const view = await render(contentElement({ initialQuery: "アニメ" }));

    expect(screen.getByTestId("anime-list-count")).toHaveTextContent(
      "1 作品以上",
    );
    await fireEvent(screen.getByTestId("anime-list"), "endReached");
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);

    mockUseAnimeList.mockReturnValue({
      data: [WORK],
      isLoading: false,
      isError: false,
      isFetching: false,
      isPlaceholderData: false,
      refetch: jest.fn(),
      error: null,
      canBrowseWorks: true,
      isAccessLoading: false,
      isSeason: false,
      hasNextPage: true,
      isFetchingNextPage: true,
      isFetchNextPageError: false,
      fetchNextPage: mockFetchNextPage,
    });
    await view.rerender(contentElement({ initialQuery: "アニメ" }));
    expect(screen.getByTestId("anime-list-loading-more")).toBeTruthy();

    mockUseAnimeList.mockReturnValue({
      data: [WORK],
      isLoading: false,
      isError: false,
      isFetching: false,
      isPlaceholderData: false,
      refetch: jest.fn(),
      error: null,
      canBrowseWorks: true,
      isAccessLoading: false,
      isSeason: false,
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: true,
      fetchNextPage: mockFetchNextPage,
    });
    await view.rerender(contentElement({ initialQuery: "アニメ" }));
    await fireEvent.press(screen.getByTestId("anime-list-retry-more"));
    expect(mockFetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("検索結果のタグ件数を数える間は後続ページも取得する", async () => {
    await render(contentElement({ initialQuery: "アニメ" }));

    await fireEvent.press(screen.getByTestId("anime-filter-button"));

    expect(mockUseAnimeList).toHaveBeenLastCalledWith(
      "アニメ",
      expect.any(String),
      {
        fetchAllPages: true,
      },
    );
  });

  it("カードには日本語タイトルと放送時期を出し、英語タイトルは出さない", async () => {
    await render(contentElement());

    expect(screen.getAllByText("テストアニメ").length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText("2026年春")).toBeTruthy();
    expect(screen.queryByText("Hidden English Title")).toBeNull();
  });

  it("カードを押すと作品詳細シートが開き、英語タイトルはシート内で見える", async () => {
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-42"));

    expect(screen.getByTestId("anime-work-detail-sheet")).toBeTruthy();
    expect(screen.getByText("Hidden English Title")).toBeTruthy();
  });

  it("詳細シートの「キャラ Tier 表を作る」から対象作品を渡して遷移する", async () => {
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-42"));
    await fireEvent.press(
      screen.getByTestId("work-detail-character-tier-list"),
    );

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "42", workTitle: "テストアニメ" },
    });
    expect(screen.queryByTestId("anime-work-detail-sheet")).toBeNull();
  });

  it("カードのリスト追加ボタンで「リストに追加」シートが開く", async () => {
    await render(contentElement());

    await fireEvent.press(screen.getByTestId("anime-item-add-to-list-42"));

    expect(screen.getByText("リストに追加")).toBeTruthy();
  });

  describe("作品情報を使えないとき（issue #561）", () => {
    const emptyResult = (overrides: Record<string, unknown>) => ({
      data: [],
      isLoading: false,
      isError: false,
      isFetching: false,
      isPlaceholderData: false,
      refetch: jest.fn(),
      error: null as unknown,
      canBrowseWorks: true,
      isAccessLoading: false,
      isSeason: true,
      hasNextPage: false,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
      fetchNextPage: mockFetchNextPage,
      ...overrides,
    });

    it("未連携かつ共用トークンが無ければ連携誘導を出す", async () => {
      mockUseAnimeList.mockReturnValueOnce(
        emptyResult({ canBrowseWorks: false }),
      );
      await render(contentElement());

      expect(screen.getByTestId("anime-list-soft-gate")).toBeTruthy();
    });

    it("共用トークンが使えなくなった（annict_shared_token_unavailable）ら連携誘導に切り替える", async () => {
      mockUseAnimeList.mockReturnValueOnce(
        emptyResult({
          isError: true,
          error: new ApiRequestError(
            503,
            "x",
            "annict_shared_token_unavailable",
          ),
        }),
      );
      await render(contentElement());

      expect(screen.getByTestId("anime-list-soft-gate")).toBeTruthy();
    });

    it("Annict のレート制限では混雑の案内を出す", async () => {
      mockUseAnimeList.mockReturnValueOnce(
        emptyResult({
          isError: true,
          error: new ApiRequestError(429, "x", "annict_rate_limited"),
        }),
      );
      await render(contentElement());

      expect(screen.queryByTestId("anime-list-soft-gate")).toBeNull();
      expect(
        screen.getByText(
          "作品情報の取得が混み合っています。しばらく待ってからお試しください。",
        ),
      ).toBeTruthy();
    });
  });
});
