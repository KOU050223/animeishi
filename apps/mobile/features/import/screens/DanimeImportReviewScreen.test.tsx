import React from "react";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react-native";
import {
  DanimeImportReviewScreen,
  useElapsedSeconds,
} from "@mobile/features/import/screens/DanimeImportReviewScreen";
import { ApiRequestError } from "@mobile/lib/apiError";
import { captureAnalyticsEvent } from "@mobile/lib/analytics/client";
import { useDanimeImportStore } from "@mobile/store/danimeImportStore";
import {
  DANIME_EXTRACT_SCHEMA_VERSION,
  type DanimeAnnictWork,
  type DanimeMatchItem,
} from "@animeishi/danime-core";

const mockRedirect = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: mockBack,
    replace: jest.fn(),
    canGoBack: () => true,
  }),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));

const mockFeatureFlags = { danimeImport: false };
jest.mock("@mobile/lib/featureFlags", () => ({
  featureFlags: {
    get danimeImport() {
      return mockFeatureFlags.danimeImport;
    },
  },
}));

const mockEpisodeJobSupported = { value: true };
jest.mock("@mobile/features/import/episodeJobSupported", () => ({
  get episodeJobSupported() {
    return mockEpisodeJobSupported.value;
  },
}));

const mockUseDanimeMatch = jest.fn();
const mockBulkMutate = jest.fn();
const mockCreateEpisodeJobMutateAsync = jest.fn();
jest.mock("@mobile/features/import/useDanimeImport", () => ({
  useDanimeMatch: (...args: unknown[]) => mockUseDanimeMatch(...args),
  useBulkRegisterWatchHistory: () => ({
    isPending: false,
    isError: false,
    mutate: mockBulkMutate,
    error: null,
  }),
  useCreateDanimeEpisodeJob: () => ({
    mutateAsync: mockCreateEpisodeJobMutateAsync,
  }),
  useDanimeEpisodeJob: () => ({ data: null }),
}));

const mockHistories: {
  data: { annictWorkId: number; state: string }[] | undefined;
  isLoading: boolean;
} = { data: [], isLoading: false };
jest.mock("@mobile/features/watch-history/useWatchHistory", () => ({
  useWatchHistoryIndex: () => ({
    data: mockHistories.data ? { items: mockHistories.data } : undefined,
    isLoading: mockHistories.isLoading,
  }),
  WATCH_STATUS_LABELS: jest.requireActual(
    "@mobile/features/watch-history/watchStatusLabels",
  ).WATCH_STATUS_LABELS,
}));

jest.mock("@mobile/components/anime-list/WorkThumbnail", () => ({
  WorkThumbnail: () => null,
}));

function setStoreLists(
  episodes?: Record<
    string,
    { partId: string; watched: boolean; label: string; subtitle: string }[]
  >,
) {
  useDanimeImportStore.getState().setLists({
    schemaVersion: DANIME_EXTRACT_SCHEMA_VERSION,
    completed: [],
    history: [{ workId: "w1", title: "作品1", partIds: ["p1"] }],
    episodes,
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockFeatureFlags.danimeImport = false;
  mockEpisodeJobSupported.value = true;
  mockUseDanimeMatch.mockReturnValue({
    data: undefined,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  });
  mockHistories.data = [];
  mockHistories.isLoading = false;
  mockCreateEpisodeJobMutateAsync.mockResolvedValue({ created: true });
  useDanimeImportStore.getState().setLists(null);
});

describe("DanimeImportReviewScreen（ネイティブ・フラグ無効）", () => {
  it("/(tabs)/library?section=history へリダイレクトする", async () => {
    await render(<DanimeImportReviewScreen />);

    expect(mockRedirect).toHaveBeenCalledWith(
      "/(tabs)/library?section=history",
    );
  });
});

describe("DanimeImportReviewScreen（照合失敗）", () => {
  it("API のエラー JSON ではなく code 別のユーザー文言を出し、戻るボタンを表示する", async () => {
    mockFeatureFlags.danimeImport = true;
    mockUseDanimeMatch.mockReturnValue({
      data: undefined,
      isFetching: false,
      error: new ApiRequestError(
        502,
        "Annict とのマッチングに失敗しました（HTTP 502）",
        "annict_upstream",
      ),
      refetch: jest.fn(),
    });
    setStoreLists();

    await render(<DanimeImportReviewScreen />);

    expect(
      screen.getByText(
        "Annict との通信に失敗しました。時間をおいて再度お試しください。",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/HTTP 502/)).toBeNull();
    expect(screen.getByLabelText("戻る")).toBeTruthy();
    expect(screen.getByLabelText("再試行")).toBeTruthy();
  });
});

describe("DanimeImportReviewScreen（既存ステータスの保護）", () => {
  function annictWork(id: number): DanimeAnnictWork {
    return {
      annictWorkId: id,
      nodeId: `Work-${id}`,
      title: `Annict作品${id}`,
      titleKana: null,
      titleEn: null,
      seasonName: null,
      seasonYear: null,
      imageUrl: null,
      malAnimeId: null,
    };
  }

  function matchItem(
    danimeWorkId: string,
    title: string,
    workId: number,
    targetState: "WATCHED" | "WATCHING" = "WATCHING",
  ): DanimeMatchItem {
    return {
      danimeWorkId,
      title,
      targetState,
      status: "exact",
      work: annictWork(workId),
      candidates: [],
    };
  }

  function stubMatchSuccess(items: DanimeMatchItem[]) {
    mockUseDanimeMatch.mockReturnValue({
      data: { items, elapsedMs: 0 },
      isFetching: false,
      error: null,
      refetch: jest.fn(),
    });
  }

  beforeEach(() => {
    mockFeatureFlags.danimeImport = true;
    setStoreLists();
  });

  it("視聴済・一時停止・断念の作品は理由を表示して選択不可にする", async () => {
    mockHistories.data = [
      { annictWorkId: 1, state: "WATCHED" },
      { annictWorkId: 2, state: "ON_HOLD" },
      { annictWorkId: 3, state: "STOP_WATCHING" },
    ];
    stubMatchSuccess([
      matchItem("w1", "視聴済作品", 1),
      matchItem("w2", "一時停止作品", 2),
      matchItem("w3", "断念作品", 3),
      matchItem("w4", "新規作品", 4),
    ]);

    await render(<DanimeImportReviewScreen />);

    expect(
      screen.getByText("Annict で「視聴済」のため変更しません"),
    ).toBeTruthy();
    expect(
      screen.getByText("Annict で「一時停止」のため変更しません"),
    ).toBeTruthy();
    expect(
      screen.getByText("Annict で「断念」のため変更しません"),
    ).toBeTruthy();
    for (const title of ["視聴済作品", "一時停止作品", "断念作品"]) {
      const checkbox = screen.getByLabelText(`${title} を登録対象にする`);
      expect(checkbox.props.accessibilityState.disabled).toBe(true);
      expect(checkbox.props.accessibilityState.checked).toBe(false);
    }

    expect(screen.getByText("1 件を Annict に登録")).toBeTruthy();
  });

  it("同じステータス登録済みは注記付きで既定オフ、視聴予定は登録対象にする", async () => {
    mockHistories.data = [
      { annictWorkId: 1, state: "WATCHING" },
      { annictWorkId: 2, state: "WANNA_WATCH" },
    ];
    stubMatchSuccess([
      matchItem("w1", "視聴中作品", 1),
      matchItem("w2", "視聴予定作品", 2),
    ]);

    await render(<DanimeImportReviewScreen />);

    expect(screen.getByText("Annict で「視聴中」登録済み")).toBeTruthy();
    const registeredCheckbox = screen.getByLabelText(
      "視聴中作品 を登録対象にする",
    );
    expect(registeredCheckbox.props.accessibilityState.checked).toBe(false);
    expect(registeredCheckbox.props.accessibilityState.disabled).toBeFalsy();
    expect(
      screen.getByLabelText("視聴予定作品 を登録対象にする").props
        .accessibilityState.checked,
    ).toBe(true);
  });

  it("作品がすべて登録済みでも視聴済みの話をジョブに登録できる", async () => {
    setStoreLists({
      w1: [{ partId: "p1", watched: true, label: "第1話", subtitle: "始まり" }],
    });
    mockHistories.data = [{ annictWorkId: 1, state: "WATCHED" }];
    stubMatchSuccess([matchItem("w1", "登録済み作品", 1)]);

    await render(<DanimeImportReviewScreen />);
    expect(
      screen.getByLabelText("登録済み作品 を登録対象にする").props
        .accessibilityState.disabled,
    ).toBe(true);
    const button = screen.getByTestId("danime-register-button");
    expect(button.props.accessibilityState?.disabled).toBe(false);
    expect(
      screen.getByText(
        "視聴済み 1 話のうち、対応付けできた話を Annict に記録します",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Annict に登録")).toBeTruthy();
    await act(async () => fireEvent.press(button));

    await waitFor(() =>
      expect(mockCreateEpisodeJobMutateAsync).toHaveBeenCalledWith({
        works: [
          {
            danimeWorkId: "w1",
            annictWorkId: 1,
            episodes: [
              {
                partId: "p1",
                watched: true,
                label: "第1話",
                subtitle: "始まり",
              },
            ],
          },
        ],
      }),
    );
    expect(mockBulkMutate).not.toHaveBeenCalled();
  });

  it("話数記録非対応（ネイティブ）ではジョブを送らず Web 版への案内を出す", async () => {
    mockEpisodeJobSupported.value = false;
    setStoreLists({
      w1: [{ partId: "p1", watched: true, label: "第1話", subtitle: "始まり" }],
    });
    mockHistories.data = [{ annictWorkId: 1, state: "WATCHED" }];
    stubMatchSuccess([matchItem("w1", "登録済み作品", 1)]);

    await render(<DanimeImportReviewScreen />);
    expect(
      screen.getByText(
        "視聴済み 1 話の記録はアプリ版では利用できません（Web 版の取り込みで記録できます）",
      ),
    ).toBeTruthy();

    await act(async () =>
      fireEvent.press(screen.getByTestId("danime-register-button")),
    );

    await waitFor(() =>
      expect(
        screen.getByText(
          "話数の記録はアプリ版では利用できません。Web 版で取り込みを実行すると記録できます。",
        ),
      ).toBeTruthy(),
    );
    expect(mockCreateEpisodeJobMutateAsync).not.toHaveBeenCalled();
    expect(mockBulkMutate).not.toHaveBeenCalled();
  });

  it("Annict に同じ状態で登録済み（same_state）の作品も視聴済みの話をジョブに登録できる", async () => {
    setStoreLists({
      w1: [{ partId: "p1", watched: true, label: "第1話", subtitle: "始まり" }],
    });
    mockHistories.data = [{ annictWorkId: 1, state: "WATCHED" }];
    stubMatchSuccess([matchItem("w1", "同状態登録済み作品", 1, "WATCHED")]);

    await render(<DanimeImportReviewScreen />);
    const checkbox = screen.getByLabelText(
      "同状態登録済み作品 を登録対象にする",
    );
    expect(checkbox.props.accessibilityState.checked).toBe(false);
    expect(checkbox.props.accessibilityState.disabled).toBeFalsy();
    expect(screen.getByText("Annict で「視聴済」登録済み")).toBeTruthy();
    const button = screen.getByTestId("danime-register-button");
    expect(button.props.accessibilityState?.disabled).toBe(false);
    expect(
      screen.getByText(
        "視聴済み 1 話のうち、対応付けできた話を Annict に記録します",
      ),
    ).toBeTruthy();
    await act(async () => fireEvent.press(button));

    await waitFor(() =>
      expect(mockCreateEpisodeJobMutateAsync).toHaveBeenCalledWith({
        works: [
          {
            danimeWorkId: "w1",
            annictWorkId: 1,
            episodes: [
              {
                partId: "p1",
                watched: true,
                label: "第1話",
                subtitle: "始まり",
              },
            ],
          },
        ],
      }),
    );
    expect(mockBulkMutate).not.toHaveBeenCalled();
  });

  it("作品登録に失敗した作品は話ジョブから外し、登録済み作品は含める", async () => {
    setStoreLists({
      w1: [{ partId: "p1", watched: true, label: "第1話", subtitle: "始まり" }],
      w2: [{ partId: "p2", watched: true, label: "第1話", subtitle: "失敗" }],
      w3: [{ partId: "p3", watched: true, label: "第1話", subtitle: "除外" }],
    });
    mockHistories.data = [{ annictWorkId: 1, state: "WATCHED" }];
    stubMatchSuccess([
      matchItem("w1", "登録済み作品", 1),
      matchItem("w2", "新規作品", 2),
      matchItem("w3", "除外する作品", 3),
    ]);
    mockBulkMutate.mockImplementation((_args, opts) => {
      void opts.onSuccess({
        results: [{ annictWorkId: 2, ok: false }],
        aborted: false,
        requestError: null,
        requestErrorStatus: null,
        elapsedMs: 1,
      });
      opts.onSettled();
    });

    await render(<DanimeImportReviewScreen />);
    await act(async () =>
      fireEvent.press(screen.getByLabelText("除外する作品 を登録対象にする")),
    );
    await act(async () =>
      fireEvent.press(screen.getByTestId("danime-register-button")),
    );

    await waitFor(() =>
      expect(mockCreateEpisodeJobMutateAsync).toHaveBeenCalledWith({
        works: [
          {
            danimeWorkId: "w1",
            annictWorkId: 1,
            episodes: [
              {
                partId: "p1",
                watched: true,
                label: "第1話",
                subtitle: "始まり",
              },
            ],
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(captureAnalyticsEvent).toHaveBeenCalledWith(
        "danime_import_complete",
        expect.objectContaining({ succeeded: "0", failed: "1" }),
      ),
    );
  });

  it("ユーザーがチェックを外した作品だけなら話ジョブを開始できない", async () => {
    setStoreLists({
      w1: [{ partId: "p1", watched: true, label: "第1話", subtitle: "除外" }],
    });
    stubMatchSuccess([matchItem("w1", "除外する作品", 1)]);

    await render(<DanimeImportReviewScreen />);
    await waitFor(() =>
      expect(
        screen.getByLabelText("除外する作品 を登録対象にする"),
      ).toBeTruthy(),
    );
    await act(async () =>
      fireEvent.press(screen.getByLabelText("除外する作品 を登録対象にする")),
    );

    expect(
      screen.getByTestId("danime-register-button").props.accessibilityState
        ?.disabled,
    ).toBe(true);
  });
});

describe("useElapsedSeconds", () => {
  beforeEach(async () => {
    jest.useFakeTimers();
  });
  afterEach(async () => {
    jest.useRealTimers();
  });

  it("active の間だけ 0.5 秒刻みで経過秒数を返し、非活性化で止まる", async () => {
    const { result, rerender } = await renderHook(
      ({ active }: { active: boolean }) => useElapsedSeconds(active),
      { initialProps: { active: false } },
    );
    expect(result.current).toBe(0);

    await rerender({ active: true });
    await act(() => jest.advanceTimersByTime(1600));
    expect(result.current).toBe(1);

    await rerender({ active: false });
    const stopped = result.current;
    await act(() => jest.advanceTimersByTime(3000));
    expect(result.current).toBe(stopped);
  });

  it("active の再立ち上がりで秒数を 0 に戻す", async () => {
    const { result, rerender } = await renderHook(
      ({ active }: { active: boolean }) => useElapsedSeconds(active),
      { initialProps: { active: true } },
    );
    await act(() => jest.advanceTimersByTime(2100));
    expect(result.current).toBe(2);

    await rerender({ active: false });
    await rerender({ active: true });

    expect(result.current).toBe(0);
  });
});
