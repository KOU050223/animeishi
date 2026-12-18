import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { Linking } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiRequestError } from "@mobile/lib/apiError";
import { featureFlags } from "@mobile/lib/featureFlags";
import type { ResponsiveLayout } from "@mobile/lib/responsive";
import { loggedInUser, signedOutUser } from "@mobile/test-utils/auth";
import { resetWatchMutations } from "@mobile/test-utils/mockWatchHistoryMutations";
import { AnimeWorkDetailSheet } from "./AnimeWorkDetailSheet";
import type { WorkDetailSheetTarget } from "./AnimeWorkDetailSheet";

const mockUseWorkDetail = jest.fn();
const mockMutateAsync = jest.fn();
const mockDeleteAsync = jest.fn();
const mockPush = jest.fn();
const mockUsePathname = jest.fn(() => "/");
const mockTrackEvent = jest.fn();
const mockAlert = jest.fn();
const mockConfirm = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockUseAnnictConnection = jest.fn();
const mockUseAnnictConnect = jest.fn();
const mockConnect = jest.fn();
const mockFunnelTrack = jest.fn();
const mockUseAnnictTokenErrorPrompt = jest.fn();
const mockPromptAnnictTokenError = jest.fn();

jest.mock("@mobile/features/works/useWorkDetail", () => ({
  useWorkDetail: (...args: unknown[]) => mockUseWorkDetail(...args),
  WORK_DETAIL_QUERY_KEY: ["works", "detail"],
  workDetailQueryKey: (userId: string, annictWorkId: number) => [
    "works",
    "detail",
    userId,
    annictWorkId,
  ],
}));

const mockUseWorkEpisodes = jest.fn();
const mockRecordEpisodeAsync = jest.fn();
const mockUnrecordEpisodeAsync = jest.fn();

jest.mock("@mobile/features/works/useWorkEpisodes", () => ({
  useWorkEpisodes: (...args: unknown[]) => mockUseWorkEpisodes(...args),
  useRecordEpisode: () => ({
    mutateAsync: mockRecordEpisodeAsync,
    isPending: false,
  }),
  useUnrecordEpisode: () => ({
    mutateAsync: mockUnrecordEpisodeAsync,
    isPending: false,
  }),
}));

const mockUseWorkRating = jest.fn();
const mockRatingUpsertAsync = jest.fn();
const mockRatingDeleteAsync = jest.fn();

jest.mock("@mobile/features/work-ratings/useWorkRating", () => ({
  useWorkRating: (...args: unknown[]) => mockUseWorkRating(...args),
  useUpsertWorkRating: () => ({
    mutateAsync: mockRatingUpsertAsync,
    isPending: false,
  }),
  useDeleteWorkRating: () => ({
    mutateAsync: mockRatingDeleteAsync,
    isPending: false,
  }),
  WORK_RATING_LABELS: { bad: "イマイチ", good: "良い", great: "最高" },
}));

jest.mock("@mobile/features/watch-history/useWatchHistory", () => {
  const mutations = jest.requireActual(
    "@mobile/test-utils/mockWatchHistoryMutations",
  );
  const serverState = () =>
    mockUseWorkDetail.mock.results.at(-1)?.value?.data?.work?.state;
  return {
    useUpsertWatchHistory: () => ({
      mutateAsync: (variables: { annictWorkId: number; data: unknown }) =>
        mutations.registerWatchMutation({
          variables,
          context: { previousState: serverState() },
          request: mockMutateAsync(variables),
        }),
      isPending: false,
    }),
    useDeleteWatchHistory: () => ({
      mutateAsync: (annictWorkId: number) => {
        const state = serverState();
        return mutations.registerWatchMutation({
          variables: annictWorkId,
          context: {
            previousItem: state == null ? undefined : { state },
            index: 0,
          },
          request: mockDeleteAsync(annictWorkId),
        });
      },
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
    useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
    useMutationState: mutations.selectWatchMutations,
  };
});

jest.mock("@mobile/lib/events", () => ({
  trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockUsePathname(),
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
  confirm: (...args: unknown[]) => mockConfirm(...args),
}));

const MOBILE_RESPONSIVE: ResponsiveLayout = {
  breakpoint: "sm",
  isTablet: false,
  isDesktop: false,
  showSidebar: false,
  windowWidth: 390,
  mainWidth: 390,
  contentWidth: 358,
};

const DESKTOP_RESPONSIVE: ResponsiveLayout = {
  breakpoint: "lg",
  isTablet: true,
  isDesktop: true,
  showSidebar: true,
  windowWidth: 1280,
  mainWidth: 1040,
  contentWidth: 976,
};

const TABLET_RESPONSIVE: ResponsiveLayout = {
  breakpoint: "md",
  isTablet: true,
  isDesktop: false,
  showSidebar: true,
  windowWidth: 820,
  mainWidth: 580,
  contentWidth: 532,
};

let mockResponsive: ResponsiveLayout = MOBILE_RESPONSIVE;

jest.mock("@mobile/lib/responsive", () => ({
  useResponsiveLayout: () => mockResponsive,
}));

jest.mock("@mobile/components/ui/bottom-sheet", () => {
  const { View } = jest.requireActual("react-native");
  const { createElement } = jest.requireActual("react");
  return {
    BottomSheet: ({
      visible,
      children,
      ...props
    }: {
      visible?: boolean;
      children?: React.ReactNode;
    }) => (visible ? createElement(View, props, children) : null),
  };
});

jest.mock("@mobile/features/annict", () => ({
  useAnnictConnection: () => mockUseAnnictConnection(),
  useAnnictConnect: () => mockUseAnnictConnect(),
  useAnnictFunnel: () => mockFunnelTrack,
  useAnnictTokenErrorPrompt: (...args: unknown[]) =>
    mockUseAnnictTokenErrorPrompt(...args),
  annictErrorKey: jest.requireActual("@mobile/features/annict/errorMessages")
    .annictErrorKey,
}));

const WORK = {
  annictWorkId: 42,
  nodeId: "n42",
  state: null,
  title: "テストアニメ",
  titleKana: null,
  titleEn: "Test Anime",
  seasonName: "2026-spring",
  seasonYear: 2026,
  imageUrl: null,
  resolvedImageUrl: null,
  hostedImageUrl: "https://api.example/images/works/42",
  malAnimeId: 1234,
};

const DETAIL = {
  work: {
    ...WORK,
    state: "WATCHING",
    titleRo: null,
    media: "TV",
    episodesCount: 12,
    noEpisodes: false,
    watchersCount: 5432,
    reviewsCount: 3,
    satisfactionRate: 87.5,
    officialSiteUrl: "https://example.com/official",
    officialSiteUrlEn: null,
    wikipediaUrl: "https://ja.wikipedia.org/wiki/example",
    wikipediaUrlEn: null,
    twitterUsername: "test_anime",
    twitterHashtag: null,
    staffs: [],
    casts: [],
  },
};

const CREDITS = {
  staffs: [
    {
      annictStaffId: 501,
      name: "山田 監督",
      role: "監督",
      resource: { kind: "person", annictId: 101 },
    },
    {
      annictStaffId: 502,
      name: "テスト制作",
      role: "アニメーション制作",
      resource: { kind: "organization", annictId: 202 },
    },
    {
      annictStaffId: 503,
      name: "企画プロ",
      role: "企画",
      resource: { kind: "organization", annictId: 203 },
    },
    {
      annictStaffId: 504,
      name: "佐藤 演出",
      role: "演出",
      resource: { kind: "person", annictId: 103 },
    },
  ],
  casts: [
    {
      annictCastId: 601,
      annictPersonId: 301,
      personName: "声優 一郎",
      characterName: "主人公",
      sortNumber: 1,
    },
    ...Array.from({ length: 11 }, (_, i) => ({
      annictCastId: 602 + i,
      annictPersonId: 302 + i,
      personName: `声優 ${i + 2}郎`,
      characterName: `キャラ${i + 2}`,
      sortNumber: i + 2,
    })),
  ],
};

const creditsDetail = () =>
  detailState({ data: { work: { ...DETAIL.work, ...CREDITS } } });

const detailState = (overrides: Record<string, unknown> = {}) => ({
  data: DETAIL,
  dataUpdatedAt: 0,
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const EPISODES = {
  episodes: [
    {
      annictEpisodeId: 101,
      number: 1,
      numberText: "第1話",
      sortNumber: 1,
      title: "はじまり",
      watched: true,
      recordsCount: 1,
      lastRecordedAt: "2026-10-01T10:00:00.000Z",
    },
    {
      annictEpisodeId: 102,
      number: 2,
      numberText: "第2話",
      sortNumber: 2,
      title: null,
      watched: false,
      recordsCount: 0,
      lastRecordedAt: null,
    },
    {
      annictEpisodeId: 103,
      number: 3,
      numberText: "第3話",
      sortNumber: 3,
      title: null,
      watched: false,
      recordsCount: 0,
      lastRecordedAt: null,
    },
  ],
};

const episodesState = (overrides: Record<string, unknown> = {}) => ({
  data: EPISODES,
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const ratingState = (overrides: Record<string, unknown> = {}) => ({
  data: { rating: null, annictRating: null },
  isLoading: false,
  isError: false,
  refetch: jest.fn(),
  ...overrides,
});

const watchedDetail = () =>
  detailState({ data: { work: { ...DETAIL.work, state: "WATCHED" } } });

const sheetElement = (
  props: {
    work?: WorkDetailSheetTarget | null;
    isFavorite?: boolean;
    onToggleFavorite?: jest.Mock;
    onOpenCharacterTierList?: jest.Mock;
    onClose?: jest.Mock;
  } = {},
) => (
  <AnimeWorkDetailSheet
    work={props.work === undefined ? WORK : props.work}
    onClose={props.onClose ?? jest.fn()}
    isFavorite={props.isFavorite ?? false}
    onToggleFavorite={props.onToggleFavorite ?? jest.fn()}
    isTogglingFavorite={false}
    onOpenCharacterTierList={props.onOpenCharacterTierList ?? jest.fn()}
  />
);

describe("AnimeWorkDetailSheet", () => {
  beforeEach(async () => {
    Object.defineProperty(featureFlags, "characterTierList", { value: true });
    jest.clearAllMocks();
    mockResponsive = MOBILE_RESPONSIVE;
    loggedInUser();
    mockUsePathname.mockReturnValue("/");
    mockUseWorkDetail.mockReturnValue(detailState());
    mockMutateAsync.mockResolvedValue({});
    mockDeleteAsync.mockResolvedValue({});
    mockInvalidateQueries.mockResolvedValue(undefined);
    mockUseAnnictConnection.mockReturnValue({
      isConnected: true,
      isLoading: false,
    });
    mockUseAnnictConnect.mockReturnValue({
      connect: mockConnect,
      disconnect: jest.fn(),
      isConnecting: false,
    });
    mockUseAnnictTokenErrorPrompt.mockReturnValue(mockPromptAnnictTokenError);
    mockPromptAnnictTokenError.mockReturnValue(false);
    mockUseWorkEpisodes.mockReturnValue(episodesState());
    mockRecordEpisodeAsync.mockResolvedValue({});
    mockUnrecordEpisodeAsync.mockResolvedValue({});
    mockUseWorkRating.mockReturnValue(ratingState());
    mockRatingUpsertAsync.mockResolvedValue({});
    mockRatingDeleteAsync.mockResolvedValue({});
    resetWatchMutations();
    await AsyncStorage.clear();
  });

  it("作品リストへの追加と d アニメストア検索を詳細から選べる", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await render(sheetElement());
    expect(screen.getByTestId("work-detail-add-to-list")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("work-detail-danime-search"));
    expect(openURL).toHaveBeenCalledWith(
      `https://animestore.docomo.ne.jp/animestore/sch_pc?searchKey=${encodeURIComponent(WORK.title)}`,
    );
    openURL.mockRestore();
  });

  it("ステータスの保存中と完了を操作欄に表示する", async () => {
    let finish: (value: unknown) => void = () => {};
    mockMutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    expect(screen.getByText("保存中…")).toBeTruthy();

    await act(async () => {
      finish({});
    });
    expect(screen.getByText("保存しました")).toBeTruthy();
  });

  it("視聴済の保存に成功したとき詳細シートに判子を出す", async () => {
    jest.useFakeTimers();
    try {
      let finish: (value: unknown) => void = () => {};
      mockMutateAsync.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      await render(sheetElement());

      await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();

      await act(async () => {
        finish({});
      });
      expect(screen.getByTestId("work-detail-watched-stamp")).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(600));
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("開き直した詳細では前回の判子を再生せず、新しい保存では再生する", async () => {
    jest.useFakeTimers();
    try {
      const resolvers: Array<(value: unknown) => void> = [];
      mockMutateAsync.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvers.push(resolve);
          }),
      );
      const view = await render(sheetElement());

      await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
      await act(async () => {
        resolvers[0]?.({});
      });
      expect(screen.getByTestId("work-detail-watched-stamp")).toBeTruthy();
      await act(async () => jest.advanceTimersByTime(600));
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();

      await view.rerender(sheetElement({ work: null }));
      await view.rerender(
        sheetElement({ work: { ...WORK, annictWorkId: 43 } }),
      );
      expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();

      await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
      await act(async () => {
        resolvers[1]?.({});
      });
      expect(screen.getByTestId("work-detail-watched-stamp")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("詳細シートで視聴済以外への変更や保存失敗では判子を出さない", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-ON_HOLD"));
    await act(async () => {});
    expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();

    mockMutateAsync.mockRejectedValueOnce(new Error("save failed"));
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    await act(async () => {});
    expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
  });

  it("評価と話数の保存中と完了をそれぞれの操作欄に表示する", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    let finishRating: (value: unknown) => void = () => {};
    let finishEpisode: (value: unknown) => void = () => {};
    mockRatingUpsertAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRating = resolve;
        }),
    );
    mockRecordEpisodeAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishEpisode = resolve;
        }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-good"));
    expect(screen.getByTestId("work-rating-save-feedback").props.children).toBe(
      "保存中…",
    );
    await act(async () => {
      finishRating({});
    });
    expect(screen.getByTestId("work-rating-save-feedback").props.children).toBe(
      "保存しました",
    );

    await fireEvent.press(screen.getByTestId("episode-record-next"));
    expect(screen.getByTestId("episode-save-feedback").props.children).toBe(
      "保存中…",
    );
    await act(async () => {
      finishEpisode({});
    });
    expect(screen.getByTestId("episode-save-feedback").props.children).toBe(
      "保存しました",
    );
  });

  it("視聴済みでも話数の視聴記録が別に必要なことを示す", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkEpisodes.mockReturnValue(
      episodesState({
        data: {
          episodes: EPISODES.episodes.map((episode) => ({
            ...episode,
            watched: false,
          })),
        },
      }),
    );
    await render(sheetElement());

    expect(
      screen.getByText(
        "視聴ステータスと話数の記録は別です。未記録の話を記録できます。",
      ),
    ).toBeTruthy();
    expect(screen.getByText("第1話の視聴を記録")).toBeTruthy();
  });

  it("別作品へ切り替えたら前の作品の保存結果を表示しない", async () => {
    const { rerender } = await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    await fireEvent.press(screen.getByTestId("work-detail-rating-good"));
    await fireEvent.press(screen.getByTestId("episode-record-next"));
    await act(async () => {});

    await rerender(sheetElement({ work: { ...WORK, annictWorkId: 43 } }));
    expect(screen.queryByTestId("status-save-feedback")).toBeNull();
    expect(screen.queryByTestId("work-rating-save-feedback")).toBeNull();
    expect(screen.queryByTestId("episode-save-feedback")).toBeNull();

    await rerender(sheetElement());
    expect(screen.queryByTestId("status-save-feedback")).toBeNull();
    expect(screen.queryByTestId("work-rating-save-feedback")).toBeNull();
    expect(screen.queryByTestId("episode-save-feedback")).toBeNull();
  });

  it("先行する保存の完了が後続操作の保存中表示を上書きしない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    const resolvers: Array<(value: unknown) => void> = [];
    mockMutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHING"));
    await fireEvent.press(screen.getByTestId("episode-check-103"));
    await act(async () => {});
    expect(mockMutateAsync).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存中…",
    );

    await act(async () => {
      resolvers[0]?.({});
    });
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存中…",
    );

    await act(async () => {
      resolvers[1]?.({});
    });
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存しました",
    );
  });

  it("先行する保存の失敗が後続操作の保存中表示を上書きしない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    const resolvers: Array<(value: unknown) => void> = [];
    const rejecters: Array<(reason: unknown) => void> = [];
    mockMutateAsync.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          resolvers.push(resolve);
          rejecters.push(reject);
        }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHING"));
    await fireEvent.press(screen.getByTestId("episode-check-103"));
    await act(async () => {});
    expect(mockMutateAsync).toHaveBeenCalledTimes(2);

    await act(async () => {
      rejecters[0]?.(new ApiRequestError(500, "視聴履歴の更新に失敗しました"));
    });
    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存中…",
    );

    await act(async () => {
      resolvers[1]?.({});
    });
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存しました",
    );
  });

  it("同じ作品を開き直したら前回の保存結果を表示しない", async () => {
    const view = await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存しました",
    );

    await view.rerender(sheetElement({ work: null }));
    await view.rerender(sheetElement());
    expect(screen.queryByTestId("status-save-feedback")).toBeNull();
  });

  it("閉じる前の保存が後から完了しても開き直した作品に結果を表示しない", async () => {
    let finish: (value: unknown) => void = () => {};
    mockMutateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const view = await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));

    await view.rerender(sheetElement({ work: null }));
    await view.rerender(sheetElement());
    await act(async () => {
      finish({});
    });
    expect(screen.queryByTestId("status-save-feedback")).toBeNull();
  });

  it("作品詳細に中間の高さと全画面の停止位置を指定する", async () => {
    await render(sheetElement());
    expect(
      screen.getByTestId("anime-work-detail-sheet").props.snapPoints,
    ).toEqual([{ fraction: 0.8 }, "full"]);
  });

  it("Web シート右上の閉じるボタン用のラベルを BottomSheet へ渡す", async () => {
    await render(sheetElement());
    expect(
      screen.getByTestId("anime-work-detail-sheet").props
        .closeButtonAccessibilityLabel,
    ).toBe("作品詳細を閉じる");
  });

  it("work が null のときシートを表示しない", async () => {
    await render(sheetElement({ work: null }));

    expect(screen.queryByTestId("anime-work-detail-sheet")).toBeNull();
  });

  it("作品の画像・タイトル（日英）・シーズン・メディア種別を表示する", async () => {
    await render(sheetElement());

    expect(screen.getByText("テストアニメ")).toBeTruthy();
    expect(screen.getByText("Test Anime")).toBeTruthy();
    expect(screen.getByTestId("work-detail-season-chip")).toBeTruthy();
    expect(screen.getByText("2026年 春")).toBeTruthy();
    expect(screen.getByTestId("work-detail-year-chip")).toBeTruthy();
    expect(screen.getByText("TV")).toBeTruthy();
    expect(screen.getByLabelText("テストアニメのサムネイル")).toBeTruthy();
  });

  it("シーズンチップを押すとシートを閉じて同じシーズンの一覧へ移る（issue #535）", async () => {
    const onClose = jest.fn();
    await render(sheetElement({ onClose }));

    await fireEvent.press(screen.getByTestId("work-detail-season-chip"));

    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/library",
      params: {
        section: "anime",
        season: "2026-spring",
        nav: expect.any(String),
      },
    });
  });

  it("年チップを押すとその年の通年の一覧へ移る（issue #535）", async () => {
    const onClose = jest.fn();
    await render(sheetElement({ onClose }));

    await fireEvent.press(screen.getByTestId("work-detail-year-chip"));

    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(tabs)/library",
      params: {
        section: "anime",
        season: "2026",
        nav: expect.any(String),
      },
    });
  });

  it("seasonYear のみの作品は年チップだけを出す", async () => {
    await render(sheetElement({ work: { ...WORK, seasonName: null } }));

    expect(screen.queryByTestId("work-detail-season-chip")).toBeNull();
    expect(screen.getByTestId("work-detail-year-chip")).toBeTruthy();
  });

  it("seasonYear / seasonName が無い作品ではチップを出さない", async () => {
    await render(
      sheetElement({ work: { ...WORK, seasonYear: null, seasonName: null } }),
    );

    expect(screen.queryByTestId("work-detail-season-chip")).toBeNull();
    expect(screen.queryByTestId("work-detail-year-chip")).toBeNull();
    expect(screen.getByText("TV")).toBeTruthy();
  });

  it("Annict の詳細情報（話数・視聴者数・満足度・リンク）を表示する", async () => {
    await render(sheetElement());

    expect(screen.getByText("全12話")).toBeTruthy();
    expect(screen.getByText("5,432人")).toBeTruthy();
    expect(screen.getByText("88%")).toBeTruthy();
    expect(screen.getByText("公式サイト")).toBeTruthy();
    expect(screen.getByText("Wikipedia")).toBeTruthy();
    expect(screen.getByText("X @test_anime")).toBeTruthy();
  });

  it("詳細取得中は基本情報だけを表示し詳細セクションを出さない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: undefined, isLoading: true }),
    );

    await render(sheetElement());

    expect(screen.getByText("テストアニメ")).toBeTruthy();
    expect(screen.queryByText("全12話")).toBeNull();
  });

  it("詳細取得に失敗したら再試行ボタンを出す", async () => {
    const refetch = jest.fn();
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: undefined, isError: true, refetch }),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-retry"));

    expect(refetch).toHaveBeenCalled();
  });

  it("詳細の視聴ステータスが選択済みのチップとして表示される", async () => {
    await render(sheetElement());

    const chip = screen.getByTestId("work-detail-status-WATCHING");
    expect(chip.props.accessibilityState?.selected).toBe(true);
  });

  it("視聴ステータスのチップを押すと upsert が呼ばれる", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      "watch_status_change",
      expect.objectContaining({ from: "WATCHING", to: "WATCHED" }),
    );
    expect(mockMutateAsync).toHaveBeenCalledWith({
      annictWorkId: 42,
      data: { state: "WATCHED" },
    });
  });

  it("サーバー値で保存値を確認できるまで楽観値を保持する", async () => {
    const { rerender } = await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    expect(mockInvalidateQueries).toHaveBeenCalled();

    // 再取得前は保存した WATCHED を保持する。確認できた時点で楽観値を下ろし、
    // その後はサーバー値に従う。
    expect(
      screen.getByTestId("work-detail-status-WATCHED").props.accessibilityState
        ?.selected,
    ).toBe(true);
    mockUseWorkDetail.mockReturnValue(
      detailState({
        data: { work: { ...DETAIL.work, state: "WATCHED" } },
        dataUpdatedAt: 100,
      }),
    );
    await rerender(sheetElement());
    mockUseWorkDetail.mockReturnValue(detailState({ dataUpdatedAt: 100 }));
    await rerender(sheetElement());
    expect(
      screen.getByTestId("work-detail-status-WATCHING").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("保存完了後に別の確定値が来たら古い楽観値を解除する", async () => {
    let resolveUpsert: (value: unknown) => void = () => {};
    mockMutateAsync.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    const { rerender } = await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
    await act(async () => {
      resolveUpsert({});
    });

    // 再取得前は古いサーバー値 WATCHING に巻き戻さない。
    expect(
      screen.getByTestId("work-detail-status-WATCHED").props.accessibilityState
        ?.selected,
    ).toBe(true);

    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: "ON_HOLD" } } }),
    );
    await rerender(sheetElement());

    expect(
      screen.getByTestId("work-detail-status-ON_HOLD").props.accessibilityState
        ?.selected,
    ).toBe(true);
    expect(
      screen.getByTestId("work-detail-status-WATCHED").props.accessibilityState
        ?.selected,
    ).toBe(false);
  });

  it("選択中のチップを再タップするとステータスを解除する", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHING"));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      "watch_status_change",
      expect.objectContaining({ from: "WATCHING", to: "NO_STATE" }),
    );
    expect(mockDeleteAsync).toHaveBeenCalledWith(42);
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("解除中は選択チップが外れた表示になる（楽観表示）", async () => {
    let resolveDelete: (v: unknown) => void = () => {};
    mockDeleteAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHING"));

    const chip = screen.getByTestId("work-detail-status-WATCHING");
    expect(chip.props.accessibilityState?.selected).toBe(false);

    await act(async () => {
      resolveDelete({ success: true });
    });
  });

  it("解除に失敗したらダイアログで通知し選択を元に戻す", async () => {
    mockDeleteAsync.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の削除に失敗しました"),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHING"));

    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
    const chip = screen.getByTestId("work-detail-status-WATCHING");
    expect(chip.props.accessibilityState?.selected).toBe(true);
  });

  it("Annict 未連携ではステータス欄が連携導線に変わりチップを出さない", async () => {
    mockUseAnnictConnection.mockReturnValue({
      isConnected: false,
      isLoading: false,
    });

    await render(sheetElement());

    expect(screen.getByTestId("work-detail-status-gate")).toBeTruthy();
    expect(screen.queryByTestId("work-detail-status-WATCHED")).toBeNull();
  });

  it("未連携ゲートの「連携する」で surface 付きの連携フローを開始する", async () => {
    mockUseAnnictConnection.mockReturnValue({
      isConnected: false,
      isLoading: false,
    });
    mockConnect.mockResolvedValueOnce({ status: "success" });

    await render(sheetElement());
    await fireEvent.press(screen.getByLabelText("連携する"));

    expect(mockConnect).toHaveBeenCalledWith({
      surface: "work_detail_sheet",
    });
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("連携状態の確認中はチップもゲートも出さない", async () => {
    mockUseAnnictConnection.mockReturnValue({
      isConnected: false,
      isLoading: true,
    });

    await render(sheetElement());

    expect(screen.queryByTestId("work-detail-status-gate")).toBeNull();
    expect(screen.queryByTestId("work-detail-status-WATCHED")).toBeNull();
  });

  it("annict_token_required の失敗は再連携プロンプトに委譲し汎用アラートを出さない", async () => {
    const tokenError = new ApiRequestError(
      401,
      "視聴履歴の更新に失敗しました",
      "annict_token_required",
    );
    mockMutateAsync.mockRejectedValue(tokenError);
    mockPromptAnnictTokenError.mockReturnValue(true);

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));

    expect(mockUseAnnictTokenErrorPrompt).toHaveBeenCalledWith(
      "work_detail_sheet",
    );
    expect(mockPromptAnnictTokenError).toHaveBeenCalledWith(tokenError);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("ステータス更新に失敗したらダイアログで通知し選択を元に戻す", async () => {
    mockMutateAsync.mockRejectedValue(
      new ApiRequestError(500, "視聴履歴の更新に失敗しました"),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));

    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
    expect(screen.getByTestId("status-save-feedback").props.children).toBe(
      "保存できませんでした",
    );
    const chip = screen.getByTestId("work-detail-status-WATCHING");
    expect(chip.props.accessibilityState?.selected).toBe(true);
  });

  it("推し登録ボタンを押すと onToggleFavorite が呼ばれる", async () => {
    const onToggleFavorite = jest.fn();
    await render(sheetElement({ onToggleFavorite }));

    await fireEvent.press(screen.getByTestId("work-detail-favorite"));

    expect(onToggleFavorite).toHaveBeenCalled();
  });

  it("「Annict で見る」を押すと Annict の作品ページを開く", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await render(sheetElement());

    await fireEvent.press(screen.getByLabelText("Annict で見る"));

    expect(openURL).toHaveBeenCalledWith("https://annict.com/works/42");
  });

  it("主要役職のスタッフと先頭のキャストをチップで表示する（issue #536）", async () => {
    mockUseWorkDetail.mockReturnValue(creditsDetail());
    await render(sheetElement());

    expect(screen.getByText("監督：山田 監督")).toBeTruthy();
    expect(screen.getByText("アニメーション制作：テスト制作")).toBeTruthy();
    expect(screen.getByText("声優 一郎（主人公）")).toBeTruthy();
    expect(screen.getByText("企画：企画プロ")).toBeTruthy();
    expect(screen.queryByText("演出：佐藤 演出")).toBeNull();
    expect(screen.queryByText("声優 12郎（キャラ12）")).toBeNull();
    expect(screen.getByTestId("work-detail-credits-toggle")).toBeTruthy();
  });

  it("キャラクター名が無いキャストは声優名だけで表示する", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({
        data: {
          work: {
            ...DETAIL.work,
            casts: [
              {
                annictCastId: 601,
                annictPersonId: 301,
                personName: "声優 一郎",
                characterName: null,
                sortNumber: 1,
              },
            ],
          },
        },
      }),
    );
    await render(sheetElement());

    expect(screen.getByText("声優 一郎")).toBeTruthy();
    expect(screen.queryByText(/（/)).toBeNull();
  });

  it("「もっと見る」を押すと残りのスタッフ・キャストをすべて表示する", async () => {
    mockUseWorkDetail.mockReturnValue(creditsDetail());
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-credits-toggle"));

    expect(screen.getByText("演出：佐藤 演出")).toBeTruthy();
    expect(screen.getByText("声優 12郎（キャラ12）")).toBeTruthy();
    expect(screen.getByText("折りたたむ")).toBeTruthy();
  });

  it("スタッフチップを押すとシートを閉じて人物・団体の作品一覧へ移る", async () => {
    mockUseWorkDetail.mockReturnValue(creditsDetail());
    const onClose = jest.fn();
    await render(sheetElement({ onClose }));

    await fireEvent.press(screen.getByText("監督：山田 監督"));
    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/people/[id]",
      params: { id: "101", name: "山田 監督" },
    });

    await fireEvent.press(screen.getByText("アニメーション制作：テスト制作"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/organizations/[id]",
      params: { id: "202", name: "テスト制作" },
    });
  });

  it("キャストチップを押すと声優の作品一覧へ移る", async () => {
    mockUseWorkDetail.mockReturnValue(creditsDetail());
    await render(sheetElement());

    await fireEvent.press(screen.getByText("声優 一郎（主人公）"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/people/[id]",
      params: { id: "301", name: "声優 一郎" },
    });
  });

  it("スタッフ・キャストが無い作品ではクレジットのセクションを出さない", async () => {
    await render(sheetElement());

    expect(screen.queryByText("スタッフ・制作会社")).toBeNull();
    expect(screen.queryByText("キャスト")).toBeNull();
    expect(screen.queryByTestId("work-detail-credits-toggle")).toBeNull();
  });

  it("「作品ページを見る」を押すとシートを閉じて animeishi の作品ページへ移る", async () => {
    const onClose = jest.fn();
    await render(sheetElement({ onClose }));

    await fireEvent.press(screen.getByTestId("work-detail-open-page"));

    expect(onClose).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/work/[id]",
      params: { id: "42" },
    });
  });

  it("詳細取得中や失敗時も作品ページへの導線を表示する", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: undefined, isLoading: true }),
    );
    await render(sheetElement());
    expect(screen.getByText("作品ページを見る")).toBeTruthy();
  });

  it("未ログインの閲覧者には作品ページではなく Annict へのリンクを出す", async () => {
    signedOutUser();
    mockUseWorkDetail.mockReturnValue(detailState({ data: undefined }));
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await render(sheetElement());

    expect(screen.queryByTestId("work-detail-open-page")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Annict で見る"));
    expect(openURL).toHaveBeenCalledWith("https://annict.com/works/42");
  });

  describe("未ログインのとき", () => {
    beforeEach(() => {
      signedOutUser();
      mockUseWorkDetail.mockReturnValue(
        detailState({ data: undefined, isLoading: false }),
      );
    });

    it("手元の情報と外部リンク・ログイン案内だけを出し、ログインが必要な操作は出さない", async () => {
      await render(sheetElement());

      expect(screen.getByText("テストアニメ")).toBeTruthy();
      expect(screen.getByLabelText("Annict で見る")).toBeTruthy();
      expect(screen.getByTestId("work-detail-danime-search")).toBeTruthy();
      expect(screen.getByTestId("work-detail-guest-prompt")).toBeTruthy();
      expect(
        screen.getByText("ログインすると視聴記録やリストへの追加ができます"),
      ).toBeTruthy();
      expect(screen.queryByText("視聴ステータス")).toBeNull();
      expect(screen.queryByTestId("work-detail-favorite")).toBeNull();
      expect(screen.queryByTestId("work-detail-add-to-list")).toBeNull();
      expect(
        screen.queryByTestId("work-detail-character-tier-list"),
      ).toBeNull();
      expect(screen.queryByTestId("episode-record-next")).toBeNull();
      expect(screen.queryByTestId("work-detail-info-skeleton")).toBeNull();
    });

    it("季節・年のチップは未ログインでも見られる公開シーズン一覧へ進む", async () => {
      const onClose = jest.fn();
      await render(sheetElement({ onClose }));

      await fireEvent.press(screen.getByTestId("work-detail-season-chip"));
      expect(onClose).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith({
        pathname: "/season/[season]",
        params: { season: "2026-spring" },
      });

      await fireEvent.press(screen.getByTestId("work-detail-year-chip"));
      expect(mockPush).toHaveBeenLastCalledWith({
        pathname: "/season/[season]",
        params: { season: "2026" },
      });
    });

    it("公開シーズン画面でログインを押すと、その画面を戻り先として保存する", async () => {
      mockUsePathname.mockReturnValue("/season/2026-spring");
      await render(sheetElement());

      await fireEvent.press(screen.getByTestId("work-detail-guest-sign-in"));

      await waitFor(async () => {
        const raw = await AsyncStorage.getItem("guestCta:pendingReturn:v1");
        expect(JSON.parse(raw ?? "{}").path).toBe("/season/2026-spring");
      });
    });

    it("共有画面でログインを押すと戻り先を保存してシートを閉じ、サインイン画面へ進む", async () => {
      mockUsePathname.mockReturnValue("/share/work-lists/tok_abc");
      const onClose = jest.fn();
      await render(sheetElement({ onClose }));

      await fireEvent.press(screen.getByTestId("work-detail-guest-sign-in"));

      expect(onClose).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/(auth)/sign-in");
      expect(mockTrackEvent).toHaveBeenCalledWith("guest_cta_tap", {
        source: "work_detail",
      });
      await waitFor(async () => {
        const raw = await AsyncStorage.getItem("guestCta:pendingReturn:v1");
        expect(JSON.parse(raw ?? "{}").path).toBe("/share/work-lists/tok_abc");
      });
    });

    it("共有画面以外でログインを押したときは戻り先を保存しない", async () => {
      mockUsePathname.mockReturnValue("/welcome");
      await render(sheetElement());

      await fireEvent.press(screen.getByTestId("work-detail-guest-sign-in"));

      expect(mockPush).toHaveBeenCalledWith("/(auth)/sign-in");
      expect(
        await AsyncStorage.getItem("guestCta:pendingReturn:v1"),
      ).toBeNull();
    });
  });

  it("ログイン済みのとき季節チップは作品一覧へのボタンになる", async () => {
    await render(sheetElement());

    expect(
      screen.getByTestId("work-detail-season-chip").props.accessibilityRole,
    ).toBe("button");
    expect(screen.queryByTestId("work-detail-guest-prompt")).toBeNull();
  });

  it("annictWorkId が無い作品では作品ページへの導線を表示しない", async () => {
    await render(sheetElement({ work: { ...WORK, annictWorkId: 0 } }));

    expect(screen.queryByTestId("work-detail-open-page")).toBeNull();
  });

  it("話数チェック一覧を表示し、視聴済みの話はチェック済みになる", async () => {
    await render(sheetElement());

    const watched = screen.getByTestId("episode-check-101");
    const unwatched = screen.getByTestId("episode-check-102");
    expect(watched.props.accessibilityState?.checked).toBe(true);
    expect(unwatched.props.accessibilityState?.checked).toBe(false);
    expect(screen.getByText("第1話")).toBeTruthy();
    expect(screen.getByText("第3話")).toBeTruthy();
  });

  it("「次の話を記録」は未視聴の先頭の話を記録する", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-record-next"));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      "episode_record",
      expect.objectContaining({ action: "record" }),
    );
    expect(mockRecordEpisodeAsync).toHaveBeenCalledTimes(1);
    expect(mockRecordEpisodeAsync).toHaveBeenCalledWith(102);
    expect(mockUnrecordEpisodeAsync).not.toHaveBeenCalled();
  });

  it("後ろの話をチェックするとそれ以前の未記録分もまとめて記録する", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));

    expect(mockRecordEpisodeAsync.mock.calls).toEqual([[102], [103]]);
    expect(mockUnrecordEpisodeAsync).not.toHaveBeenCalled();
  });

  it("チェック済みの話を押すとタップした 1 話だけ記録を解除する", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-101"));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      "episode_record",
      expect.objectContaining({ action: "unrecord" }),
    );
    expect(mockUnrecordEpisodeAsync).toHaveBeenCalledTimes(1);
    expect(mockUnrecordEpisodeAsync).toHaveBeenCalledWith(101);
    expect(mockRecordEpisodeAsync).not.toHaveBeenCalled();
  });

  it("全話視聴済みなら「全話記録済み」の無効ボタンを出す", async () => {
    mockUseWorkEpisodes.mockReturnValue(
      episodesState({
        data: {
          episodes: EPISODES.episodes.map((e) => ({ ...e, watched: true })),
        },
      }),
    );

    await render(sheetElement());

    const button = screen.getByTestId("episode-record-next");
    expect(screen.getByText("全話記録済み")).toBeTruthy();
    expect(button.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(button);
    expect(mockRecordEpisodeAsync).not.toHaveBeenCalled();
  });

  it("話の記録に失敗したらダイアログで通知する", async () => {
    mockRecordEpisodeAsync.mockRejectedValue(
      new ApiRequestError(500, "話の記録に失敗しました"),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("episode-record-next"));

    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
    expect(screen.getByTestId("episode-save-feedback").props.children).toBe(
      "保存できませんでした",
    );
  });

  it("話数取得に失敗したら再試行ボタンを出す", async () => {
    const refetch = jest.fn();
    mockUseWorkEpisodes.mockReturnValue(
      episodesState({ data: undefined, isError: true, refetch }),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("episode-list-retry"));

    expect(refetch).toHaveBeenCalled();
  });

  it("話が 1 件も無い作品では話数セクションを出さない", async () => {
    mockUseWorkEpisodes.mockReturnValue(
      episodesState({ data: { episodes: [] } }),
    );

    await render(sheetElement());

    expect(screen.queryByTestId("episode-record-next")).toBeNull();
    expect(screen.queryByTestId("episode-check-101")).toBeNull();
  });

  it("Annict 未連携では話数セクションを出さない（連携導線のみ）", async () => {
    mockUseAnnictConnection.mockReturnValue({
      isConnected: false,
      isLoading: false,
    });

    await render(sheetElement());

    expect(screen.getByTestId("work-detail-status-gate")).toBeTruthy();
    expect(screen.queryByTestId("episode-record-next")).toBeNull();
    expect(mockUseWorkEpisodes).not.toHaveBeenCalled();
  });

  it("ステータス未設定で話を記録すると「視聴中」にする", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-102"));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith({
        annictWorkId: 42,
        data: { state: "WATCHING" },
      }),
    );
  });

  it("全話が記録済みになると「視聴済み」にする", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith({
        annictWorkId: 42,
        data: { state: "WATCHED" },
      }),
    );
  });

  it("「視聴中」から全話記録済みになったら「視聴済み」にする", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith({
        annictWorkId: 42,
        data: { state: "WATCHED" },
      }),
    );
    expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
  });

  it("「視聴中」のまま途中までの記録ではステータスを変えない", async () => {
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-102"));
    await act(async () => {});

    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("視聴予定など明示的なステータスは記録で上書きしない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: "WANNA_WATCH" } } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));
    await act(async () => {});

    expect(mockRecordEpisodeAsync).toHaveBeenCalledWith(103);
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("一部の話の記録に失敗しても、残りが記録できていれば未設定から「視聴中」にする", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    mockRecordEpisodeAsync
      .mockRejectedValueOnce(new ApiRequestError(500, "話の記録に失敗しました"))
      .mockResolvedValue({});
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));

    await waitFor(() =>
      expect(mockMutateAsync).toHaveBeenCalledWith({
        annictWorkId: 42,
        data: { state: "WATCHING" },
      }),
    );
    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
  });

  it("記録が全滅したらステータスは変えない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    mockRecordEpisodeAsync.mockRejectedValue(
      new ApiRequestError(500, "話の記録に失敗しました"),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-102"));
    await act(async () => {});

    expect(mockMutateAsync).not.toHaveBeenCalled();
    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
  });

  it("記録の完了前に別ステータスを選んだ作品は自動更新で上書きしない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: { work: { ...DETAIL.work, state: null } } }),
    );
    const resolvers: Array<(v: unknown) => void> = [];
    mockRecordEpisodeAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    mockMutateAsync.mockImplementation(() => new Promise(() => {}));
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));
    await fireEvent.press(screen.getByTestId("work-detail-status-WANNA_WATCH"));

    await act(async () => {
      resolvers.forEach((resolve) => resolve({ recorded: true }));
    });

    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    expect(mockMutateAsync).toHaveBeenCalledWith({
      annictWorkId: 42,
      data: { state: "WANNA_WATCH" },
    });
  });

  it("詳細の取得が終わる前に話を記録してもステータスは変えない", async () => {
    mockUseWorkDetail.mockReturnValue(
      detailState({ data: undefined, isLoading: true }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-102"));
    await act(async () => {});

    expect(mockRecordEpisodeAsync).toHaveBeenCalledWith(102);
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("記録の完了前に別作品へ切り替わったらその作品のステータスを変えない", async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    mockRecordEpisodeAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { rerender } = await render(sheetElement());

    await fireEvent.press(screen.getByTestId("episode-check-103"));
    expect(mockRecordEpisodeAsync).toHaveBeenCalled();

    await rerender(sheetElement({ work: { ...WORK, annictWorkId: 43 } }));

    await act(async () => {
      resolvers.forEach((resolve) => resolve({ recorded: true }));
    });

    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("「キャラ Tier 表を作る」を押すとシートを閉じて対象作品を onOpenCharacterTierList に渡す", async () => {
    const onOpenCharacterTierList = jest.fn();
    const onClose = jest.fn();
    await render(sheetElement({ onOpenCharacterTierList, onClose }));

    await fireEvent.press(
      screen.getByTestId("work-detail-character-tier-list"),
    );

    expect(onClose).toHaveBeenCalled();
    expect(onOpenCharacterTierList).toHaveBeenCalledWith(WORK);
  });

  it("視聴済み作品に 3 段階の評価チップを表示する", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());

    await render(sheetElement());

    expect(screen.getByTestId("work-detail-rating-bad")).toBeTruthy();
    expect(screen.getByTestId("work-detail-rating-good")).toBeTruthy();
    expect(screen.getByTestId("work-detail-rating-great")).toBeTruthy();
    expect(screen.getByText("イマイチ")).toBeTruthy();
    expect(screen.getByText("良い")).toBeTruthy();
    expect(screen.getByText("最高")).toBeTruthy();
  });

  it("視聴済みでなく未評価の作品には評価セクションを出さない", async () => {
    await render(sheetElement());

    expect(screen.queryByText("この作品の評価")).toBeNull();
    expect(screen.queryByTestId("work-detail-rating-bad")).toBeNull();
    expect(screen.queryByTestId("work-detail-rating-good")).toBeNull();
    expect(screen.queryByTestId("work-detail-rating-great")).toBeNull();
  });

  it("視聴済みでなくても保存済み評価があれば評価セクションを出す", async () => {
    mockUseWorkDetail.mockReturnValue(detailState());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: "good", annictRating: null } }),
    );

    await render(sheetElement());

    expect(screen.getByText("この作品の評価")).toBeTruthy();
    expect(
      screen.getByTestId("work-detail-rating-good").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("視聴中に戻した作品でも評価を外せる", async () => {
    mockUseWorkDetail.mockReturnValue(detailState());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: "good", annictRating: null } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-good"));

    expect(mockRatingDeleteAsync).toHaveBeenCalled();
    expect(mockRatingUpsertAsync).not.toHaveBeenCalled();
  });

  it("保存済みの評価が選択済みチップとして表示される", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: "great", annictRating: null } }),
    );

    await render(sheetElement());

    const chip = screen.getByTestId("work-detail-rating-great");
    expect(chip.props.accessibilityState?.selected).toBe(true);
  });

  it("Annict の評価は未保存でも初期値として選択表示される", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: null, annictRating: "good" } }),
    );

    await render(sheetElement());

    const chip = screen.getByTestId("work-detail-rating-good");
    expect(chip.props.accessibilityState?.selected).toBe(true);
  });

  it("D1 の評価があれば Annict 初期値ではなく D1 を選択表示する", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: "bad", annictRating: "great" } }),
    );

    await render(sheetElement());

    expect(
      screen.getByTestId("work-detail-rating-bad").props.accessibilityState
        ?.selected,
    ).toBe(true);
    expect(
      screen.getByTestId("work-detail-rating-great").props.accessibilityState
        ?.selected,
    ).toBe(false);
  });

  it("評価チップを押すと保存される", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-great"));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      "work_rating_change",
      expect.objectContaining({ from: "none", to: "great" }),
    );
    expect(mockRatingUpsertAsync).toHaveBeenCalledWith({ rating: "great" });
    expect(
      screen.getByTestId("work-detail-rating-great").props.accessibilityState
        ?.selected,
    ).toBe(true);
  });

  it("選択中のチップを再タップすると評価を解除する", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: "good", annictRating: null } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-good"));

    expect(mockRatingDeleteAsync).toHaveBeenCalled();
    expect(mockRatingUpsertAsync).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("work-detail-rating-good").props.accessibilityState
        ?.selected,
    ).toBe(false);
  });

  it("Annict 初期値だけの選択を外しても削除 API は呼ばない", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: { rating: null, annictRating: "good" } }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-good"));

    expect(mockRatingDeleteAsync).not.toHaveBeenCalled();
    expect(mockRatingUpsertAsync).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("work-detail-rating-good").props.accessibilityState
        ?.selected,
    ).toBe(false);
  });

  it("保存に失敗したらアラートを出して選択を元に戻す", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    mockRatingUpsertAsync.mockRejectedValue(
      Object.assign(new Error("fail"), { rolledBack: true }),
    );
    await render(sheetElement());

    await fireEvent.press(screen.getByTestId("work-detail-rating-great"));

    expect(mockAlert).toHaveBeenCalledWith(
      "更新できませんでした",
      expect.any(String),
      expect.objectContaining({ okLabel: "OK" }),
    );
    expect(screen.getByTestId("work-rating-save-feedback").props.children).toBe(
      "保存できませんでした",
    );
    expect(
      screen.getByTestId("work-detail-rating-great").props.accessibilityState
        ?.selected,
    ).toBe(false);
  });

  it("評価の取得に失敗したら再試行ボタンを出す", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    const refetch = jest.fn();
    mockUseWorkRating.mockReturnValue(
      ratingState({ data: undefined, isError: true, refetch }),
    );

    await render(sheetElement());
    await fireEvent.press(screen.getByTestId("work-rating-retry"));

    expect(refetch).toHaveBeenCalled();
  });

  it("初回だけ「評価するとおすすめの精度が上がります」と説明を出す", async () => {
    mockUseWorkDetail.mockReturnValue(watchedDetail());
    const first = await render(sheetElement());

    expect(
      await screen.findByText("評価するとおすすめの精度が上がります"),
    ).toBeTruthy();
    await first.unmount();

    await render(sheetElement());
    expect(
      screen.queryByText("評価するとおすすめの精度が上がります"),
    ).toBeNull();
  });

  describe("PC 幅の中央ダイアログ・2 列レイアウト（issue #1037）", () => {
    it("スマホ幅・ネイティブではボトムシート表示を維持する", async () => {
      mockResponsive = MOBILE_RESPONSIVE;
      await render(sheetElement());

      expect(
        screen.getByTestId("anime-work-detail-sheet").props.webPresentation,
      ).toBe("sheet");
      expect(screen.queryByTestId("work-detail-dialog-layout")).toBeNull();
    });

    it("PC 幅では中央ダイアログで開き、左にキービジュアル・右に情報の 2 列で表示する", async () => {
      mockResponsive = DESKTOP_RESPONSIVE;
      await render(sheetElement());

      const sheet = screen.getByTestId("anime-work-detail-sheet");
      expect(sheet.props.webPresentation).toBe("dialog");
      expect(sheet.props.webDialogMaxWidth).toBe(880);
      expect(sheet.props.closeButtonAccessibilityLabel).toBe(
        "作品詳細を閉じる",
      );

      const posterColumn = screen.getByTestId(
        "work-detail-dialog-poster-column",
      );
      const infoColumn = screen.getByTestId("work-detail-dialog-info-column");

      expect(
        within(posterColumn).getByLabelText("テストアニメのサムネイル"),
      ).toBeTruthy();
      expect(
        within(posterColumn).getByTestId("work-detail-open-page"),
      ).toBeTruthy();

      expect(within(infoColumn).getByText("テストアニメ")).toBeTruthy();
      expect(within(infoColumn).getByText("Test Anime")).toBeTruthy();
      expect(
        within(infoColumn).getByTestId("work-detail-status-WATCHING"),
      ).toBeTruthy();
      expect(
        within(infoColumn).getByTestId("episode-record-next"),
      ).toBeTruthy();
      expect(within(infoColumn).getByText("全12話")).toBeTruthy();
      expect(screen.getByTestId("work-detail-dialog-info-scroll")).toBeTruthy();
    });

    it("タブレット幅（md）でも中央ダイアログの 2 列レイアウトで開く", async () => {
      mockResponsive = TABLET_RESPONSIVE;
      await render(sheetElement());

      expect(
        screen.getByTestId("anime-work-detail-sheet").props.webPresentation,
      ).toBe("dialog");
      expect(screen.getByTestId("work-detail-dialog-layout")).toBeTruthy();
    });

    it("PC ダイアログでステータス変更・判子演出・推し登録・話数記録が動作する", async () => {
      jest.useFakeTimers();
      try {
        mockResponsive = DESKTOP_RESPONSIVE;
        const onToggleFavorite = jest.fn();
        await render(sheetElement({ onToggleFavorite }));

        await fireEvent.press(screen.getByTestId("work-detail-status-WATCHED"));
        await act(async () => {});
        expect(mockMutateAsync).toHaveBeenCalledWith({
          annictWorkId: 42,
          data: { state: "WATCHED" },
        });
        expect(screen.getByTestId("work-detail-watched-stamp")).toBeTruthy();

        await fireEvent.press(screen.getByTestId("work-detail-favorite"));
        expect(onToggleFavorite).toHaveBeenCalledTimes(1);

        await fireEvent.press(screen.getByTestId("episode-record-next"));
        await act(async () => {});
        expect(mockRecordEpisodeAsync).toHaveBeenCalledWith(102);

        await act(async () => jest.advanceTimersByTime(600));
        expect(screen.queryByTestId("work-detail-watched-stamp")).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it("未ログイン（ゲスト）でも PC 幅では 2 列ダイアログでゲスト向け操作を表示する", async () => {
      mockResponsive = DESKTOP_RESPONSIVE;
      signedOutUser();
      await render(sheetElement());

      expect(
        screen.getByTestId("anime-work-detail-sheet").props.webPresentation,
      ).toBe("dialog");
      const posterColumn = screen.getByTestId(
        "work-detail-dialog-poster-column",
      );
      const infoColumn = screen.getByTestId("work-detail-dialog-info-column");

      expect(
        within(posterColumn).getByLabelText("テストアニメのサムネイル"),
      ).toBeTruthy();
      expect(
        within(posterColumn).queryByTestId("work-detail-open-page"),
      ).toBeNull();
      expect(
        within(infoColumn).getByTestId("work-detail-guest-prompt"),
      ).toBeTruthy();
      expect(
        within(infoColumn).getByTestId("work-detail-guest-sign-in"),
      ).toBeTruthy();
    });
  });
});
