import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SeasonBestScreen } from "@mobile/features/season-best/screens/SeasonBestScreen";
import type { SeasonBestResponse } from "@mobile/lib/queries/seasonBests";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
}));

jest.mock("@mobile/lib/dialog", () => ({ alert: jest.fn() }));

jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => undefined),
}));

jest.mock("@mobile/lib/webUrl", () => ({ webUrl: "https://web.test" }));

const mockShare = jest.fn(async (_input: unknown) => undefined);
jest.mock("@mobile/features/season-best/share", () => ({
  shareSeasonBest: (input: unknown) => mockShare(input),
}));

let mockData: SeasonBestResponse;
const mockMutate = jest.fn();
jest.mock("@mobile/features/season-best/useSeasonBest", () => ({
  useSeasonBest: () => ({
    data: mockData,
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
  useSaveSeasonBest: () => ({ mutate: mockMutate, isPending: false }),
}));

function work(annictWorkId: number): SeasonBestResponse["works"][number] {
  return {
    annictWorkId,
    title: `作品${annictWorkId}`,
    imageUrl: null,
    resolvedImageUrl: null,
    hostedImageUrl: null,
    state: "WATCHED",
    rating: null,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockData = {
    season: "2026-autumn",
    works: [1, 2, 3, 4].map(work),
    suggestedAnnictWorkIds: [2],
    saved: null,
  };
});

describe("SeasonBestScreen", () => {
  it("評価から出した候補を最初から選んでおき、選んだ順で保存する", async () => {
    await render(<SeasonBestScreen season="2026-autumn" />);
    await fireEvent.press(screen.getByTestId("season-best-work-4"));
    await fireEvent.press(screen.getByTestId("season-best-save"));
    expect(mockMutate).toHaveBeenCalledWith(
      { season: "2026-autumn", annictWorkIds: [2, 4] },
      expect.anything(),
    );
  });

  it("3 本選んだら残りの作品は選べない", async () => {
    mockData = { ...mockData, suggestedAnnictWorkIds: [1, 2, 3] };
    await render(<SeasonBestScreen season="2026-autumn" />);
    expect(
      screen.getByTestId("season-best-work-4").props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it("保存済みの選択のままなら、ハッシュタグ入りの文で共有できる", async () => {
    mockData = {
      ...mockData,
      saved: { annictWorkIds: [2], shareToken: "tok" },
    };
    await render(<SeasonBestScreen season="2026-autumn" />);
    await fireEvent.press(screen.getByTestId("season-best-share"));
    expect(mockShare).toHaveBeenCalledWith({
      text: "2026年秋アニメのマイベストを選びました #アニ名刺今期ベスト",
      url: "https://web.test/share/season-bests/tok",
    });
  });

  it("選択を変えたら保存し直すまで共有ボタンを出さない", async () => {
    mockData = {
      ...mockData,
      saved: { annictWorkIds: [2], shareToken: "tok" },
    };
    await render(<SeasonBestScreen season="2026-autumn" />);
    await fireEvent.press(screen.getByTestId("season-best-work-1"));
    expect(screen.queryByTestId("season-best-share")).toBeNull();
    expect(screen.getByTestId("season-best-save")).toBeTruthy();
  });

  it("取り直した候補から消えた作品は選択から外して保存する", async () => {
    mockData = { ...mockData, suggestedAnnictWorkIds: [2, 3] };
    const view = await render(<SeasonBestScreen season="2026-autumn" />);
    mockData = { ...mockData, works: [1, 2].map(work) };
    await view.rerender(<SeasonBestScreen season="2026-autumn" />);
    await fireEvent.press(screen.getByTestId("season-best-save"));
    expect(mockMutate).toHaveBeenCalledWith(
      { season: "2026-autumn", annictWorkIds: [2] },
      expect.anything(),
    );
  });

  it("形式の違うクールはエラーを出す", async () => {
    await render(<SeasonBestScreen season="2026-fall" />);
    expect(screen.getByText("クールの指定が正しくありません")).toBeTruthy();
  });
});
