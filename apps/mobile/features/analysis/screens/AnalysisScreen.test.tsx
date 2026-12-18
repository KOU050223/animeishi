import React from "react";
import { loggedInUser } from "@mobile/test-utils/auth";
import { fireEvent, render, screen } from "@testing-library/react-native";
import AnalysisScreen from "@mobile/app/analysis";
import { ApiRequestError } from "@mobile/lib/apiError";
import { featureFlags } from "@mobile/lib/featureFlags";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockUseRecommendations = jest.fn();
const mockMutateHistory = jest.fn();
const mockToggleFavorite = jest.fn();
const mockTrackEvent = jest.fn();
const mockAlert = jest.fn();
const mockUseAnnictConnection = jest.fn();
const mockUseAnnictConnect = jest.fn();
const mockFunnelTrack = jest.fn();
const mockUseAnnictTokenErrorPrompt = jest.fn();
const mockPromptAnnictTokenError = jest.fn();
let mockWatchHistoryCount = 12;

jest.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: any) => {
      const { Text } = require("react-native");
      return (
        <>
          {options?.headerLeft ? options.headerLeft({}) : null}
          {options?.title ? <Text>{options.title}</Text> : null}
        </>
      );
    },
  },
  useRouter: () => ({
    canGoBack: () => true,
    back: mockBack,
    push: mockPush,
    replace: jest.fn(),
  }),
}));

jest.mock("@mobile/features/analysis/useAnalysis", () => ({
  useAnalysis: () => ({
    data: {
      analysis: {
        summary: "アクションものをよく見ています",
        epithet: "アクション巡礼者",
        recommendedGenres: ["アクション"],
        sections: [
          {
            key: "genres",
            title: "よく見るジャンル",
            insight: "アクション中心の傾向です",
            facts: [
              {
                label: "集計対象",
                value:
                  "視聴を始めた 11 件のうち、ジャンル情報のある 10 件（全履歴 12 件）",
              },
              { label: "Action", value: "6 件（60%）" },
            ],
            evidenceWorks: [
              { annictWorkId: 7, title: "根拠アニメ", state: "WATCHED" },
              { annictWorkId: 8, title: "断念アニメ", state: "STOP_WATCHING" },
            ],
          },
        ],
        workCount: 12,
        generatedAt: "2026-01-01T00:00:00Z",
      },
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useGenerateAnalysis: () => ({ mutate: jest.fn(), isPending: false }),
}));

const RECOMMENDED_WORK = {
  annictWorkId: 42,
  title: "おすすめアニメ",
  titleKana: null,
  titleEn: "Recommended Anime",
  seasonName: "2026-spring",
  seasonYear: 2026,
  hostedImageUrl: null,
  reason: "好みに合いそう",
};

jest.mock("@mobile/features/analysis/useRecommendations", () => ({
  useRecommendations: () => mockUseRecommendations(),
  useGenerateRecommendations: () => ({
    mutate: jest.fn(),
    isPending: false,
  }),
}));

jest.mock("@mobile/features/watch-history/useWatchHistory", () => ({
  useUpsertWatchHistory: () => ({
    mutate: mockMutateHistory,
    mutateAsync: jest.fn(() => Promise.resolve({})),
    isPending: false,
  }),
  useDeleteWatchHistory: () => ({
    mutateAsync: jest.fn(() => Promise.resolve({})),
    isPending: false,
  }),
  useWatchHistoryIndex: () => ({
    data: { items: Array(mockWatchHistoryCount).fill({}) },
  }),
  WATCH_STATUS_LABELS: {
    WATCHING: "視聴中",
    WATCHED: "視聴済",
    ON_HOLD: "一時停止",
    STOP_WATCHING: "断念",
    WANNA_WATCH: "視聴予定",
  },
}));

jest.mock("@mobile/features/favorites/useFavorites", () => ({
  useFavoriteIds: () => new Set<number>(),
  useToggleFavorite: () => ({
    toggle: mockToggleFavorite,
    isPending: false,
  }),
}));

jest.mock("@mobile/features/works/useWorkDetail", () => ({
  useWorkDetail: () => ({
    data: undefined,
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

jest.mock("@tanstack/react-query", () => ({
  ...jest.requireActual("@tanstack/react-query"),
  useQueryClient: () => ({
    invalidateQueries: jest.fn(() => Promise.resolve()),
  }),
  useMutationState: () => [],
}));

jest.mock("@mobile/lib/events", () => ({
  trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: (...args: unknown[]) => mockAlert(...args),
  confirm: jest.fn(),
}));

jest.mock("@mobile/features/annict", () => ({
  useAnnictConnection: () => mockUseAnnictConnection(),
  useAnnictConnect: () => mockUseAnnictConnect(),
  useAnnictFunnel: () => mockFunnelTrack,
  useAnnictTokenErrorPrompt: (...args: unknown[]) =>
    mockUseAnnictTokenErrorPrompt(...args),
  annictErrorKey: jest.requireActual("@mobile/features/annict/errorMessages")
    .annictErrorKey,
}));

const stubAnnictDefaults = () => {
  mockUseAnnictConnection.mockReturnValue({
    isConnected: true,
    isLoading: false,
  });
  mockUseAnnictConnect.mockReturnValue({
    connect: jest.fn(),
    disconnect: jest.fn(),
    isConnecting: false,
  });
  mockUseAnnictTokenErrorPrompt.mockReturnValue(mockPromptAnnictTokenError);
  mockPromptAnnictTokenError.mockReturnValue(false);
};

describe("AnalysisScreen のレポート項目", () => {
  beforeEach(async () => {
    loggedInUser();
    jest.clearAllMocks();
    mockWatchHistoryCount = 12;
    stubAnnictDefaults();
    mockUseRecommendations.mockReturnValue({
      data: { recommendations: null },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
  });

  it("AI で処理する視聴データの範囲を説明する", async () => {
    await render(<AnalysisScreen />);

    expect(
      screen.getByText(
        /視聴履歴（作品タイトル・視聴ステータス・作品評価）と選択したジャンルを Cloudflare Workers AI で処理します/,
      ),
    ).toBeTruthy();
  });

  it("名刺の傾向バッジに載る称号を表示する", async () => {
    await render(<AnalysisScreen />);

    expect(screen.getByText("アクション巡礼者")).toBeTruthy();
  });

  it("セクションの項目名・解釈文・集計値・根拠作品を表示する", async () => {
    await render(<AnalysisScreen />);

    expect(screen.getByText("よく見るジャンル")).toBeTruthy();
    expect(screen.getByText("アクション中心の傾向です")).toBeTruthy();
    expect(screen.getByText("Action")).toBeTruthy();
    expect(screen.getByText("6 件（60%）")).toBeTruthy();
    expect(
      screen.getByText("視聴予定を除き、ジャンル情報のある作品を集計"),
    ).toBeTruthy();
    expect(screen.queryByText(/現在の視聴履歴:/)).toBeNull();
    expect(screen.getByText("・根拠アニメ（視聴済）")).toBeTruthy();
    expect(screen.getByText("・断念アニメ（断念）")).toBeTruthy();
  });

  it("分析件数と集計時点を示し、現在の履歴件数が異なると再分析を促す", async () => {
    mockWatchHistoryCount = 13;
    await render(<AnalysisScreen />);

    expect(screen.getByText("集計時点の視聴履歴: 12 件")).toBeTruthy();
    expect(screen.getByText(/集計日時:/)).toBeTruthy();
    expect(screen.getByText(/現在の視聴履歴: 13 件/)).toBeTruthy();
    expect(
      screen.getByText(/再分析すると現在の履歴で更新されます/),
    ).toBeTruthy();
  });
});

describe("AnalysisScreen のおすすめカード", () => {
  beforeEach(async () => {
    loggedInUser();
    jest.clearAllMocks();
    mockWatchHistoryCount = 12;
    mockUseRecommendations.mockReturnValue({
      data: {
        recommendations: {
          works: [RECOMMENDED_WORK],
          generatedAt: "2026-01-01T00:00:00Z",
        },
      },
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
    });
    stubAnnictDefaults();
  });

  it("おすすめ作品のタイトル・理由・シーズンを表示する", async () => {
    await render(<AnalysisScreen />);

    expect(screen.getAllByText("おすすめアニメ").length).toBeGreaterThan(0);
    expect(screen.getByText("好みに合いそう")).toBeTruthy();
    expect(screen.getByText("2026年春")).toBeTruthy();
  });

  it("「詳細」を押すと作品詳細シートが開く", async () => {
    await render(<AnalysisScreen />);

    await fireEvent.press(screen.getByTestId("recommendation-detail-42"));

    expect(screen.getByTestId("anime-work-detail-sheet")).toBeTruthy();
    expect(screen.getByText("Recommended Anime")).toBeTruthy();
  });

  it("シートの「キャラ Tier 表を作る」から対象作品を渡して遷移する", async () => {
    Object.defineProperty(featureFlags, "characterTierList", { value: true });
    await render(<AnalysisScreen />);

    await fireEvent.press(screen.getByTestId("recommendation-detail-42"));
    await fireEvent.press(
      screen.getByTestId("work-detail-character-tier-list"),
    );

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "42", workTitle: "おすすめアニメ" },
    });
    expect(screen.queryByTestId("anime-work-detail-sheet")).toBeNull();
  });

  it("「見たい」を押すと WANNA_WATCH で視聴履歴を登録する", async () => {
    await render(<AnalysisScreen />);

    await fireEvent.press(screen.getByTestId("recommendation-wanna-watch-42"));

    expect(mockMutateHistory).toHaveBeenCalledWith(
      { annictWorkId: 42, data: { state: "WANNA_WATCH" } },
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    );
  });

  it("「見たい」登録が annict_token_required で失敗したとき再連携プロンプトに委譲し汎用アラートを出さない", async () => {
    const tokenError = new ApiRequestError(
      401,
      "視聴履歴の更新に失敗しました",
      "annict_token_required",
    );
    mockPromptAnnictTokenError.mockReturnValue(true);

    await render(<AnalysisScreen />);
    await fireEvent.press(screen.getByTestId("recommendation-wanna-watch-42"));

    const [, options] = mockMutateHistory.mock.calls[0];
    options.onError(tokenError);

    expect(mockUseAnnictTokenErrorPrompt).toHaveBeenCalledWith("analysis");
    expect(mockPromptAnnictTokenError).toHaveBeenCalledWith(tokenError);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("「見たい」登録がトークン起因でない失敗は従来どおり汎用アラートを出す", async () => {
    const otherError = new ApiRequestError(500, "視聴履歴の更新に失敗しました");

    await render(<AnalysisScreen />);
    await fireEvent.press(screen.getByTestId("recommendation-wanna-watch-42"));

    const [, options] = mockMutateHistory.mock.calls[0];
    options.onError(otherError);

    expect(mockPromptAnnictTokenError).toHaveBeenCalledWith(otherError);
    expect(mockAlert).toHaveBeenCalledWith(
      "「見たい」の登録に失敗しました",
      "視聴履歴の更新に失敗しました",
      { okLabel: "OK" },
    );
  });
});
