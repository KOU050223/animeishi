import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { SeasonBestHomeCard } from "@mobile/features/season-best/components/SeasonBestHomeCard";

type SeasonBestData = {
  works: { annictWorkId: number }[];
  saved: { annictWorkIds: number[]; shareToken: string } | null;
};

let mockData: SeasonBestData | undefined;
const mockUseSeasonBest = jest.fn((_season: string | null) => ({
  data: mockData,
}));
const mockPush = jest.fn();

jest.mock("@mobile/features/season-best/useSeasonBest", () => ({
  useSeasonBest: (season: string | null) => mockUseSeasonBest(season),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// 2026 年秋クールが終わった翌日（JST 2027-01-02）
const AFTER_AUTUMN = new Date("2027-01-01T15:00:00.000Z");
const MID_AUTUMN = new Date("2026-12-14T00:00:00.000Z");

beforeEach(() => {
  jest.clearAllMocks();
  mockData = { works: [{ annictWorkId: 1 }], saved: null };
});

describe("SeasonBestHomeCard", () => {
  it("クールが終わって 2 週間以内なら、終わったクールの選択画面へ誘導する", async () => {
    await render(<SeasonBestHomeCard now={AFTER_AUTUMN} />);
    expect(mockUseSeasonBest).toHaveBeenCalledWith("2026-autumn");
    expect(screen.getByText("2026年秋アニメのマイベストを選ぼう")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("season-best-home-card"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/season-best",
      params: { season: "2026-autumn" },
    });
  });

  it("保存済みなら見直す導線にする", async () => {
    mockData = {
      works: [{ annictWorkId: 1 }],
      saved: { annictWorkIds: [1], shareToken: "tok" },
    };
    await render(<SeasonBestHomeCard now={AFTER_AUTUMN} />);
    expect(screen.getByText("2026年秋アニメのマイベストを見直す")).toBeTruthy();
  });

  it("クールの途中は出さない", async () => {
    await render(<SeasonBestHomeCard now={MID_AUTUMN} />);
    expect(mockUseSeasonBest).toHaveBeenCalledWith(null);
    expect(screen.queryByTestId("season-best-home-card")).toBeNull();
  });

  it("選べる作品が 0 本なら出さない", async () => {
    mockData = { works: [], saved: null };
    await render(<SeasonBestHomeCard now={AFTER_AUTUMN} />);
    expect(screen.queryByTestId("season-best-home-card")).toBeNull();
  });
});
