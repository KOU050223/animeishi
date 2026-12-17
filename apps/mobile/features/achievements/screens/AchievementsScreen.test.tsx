import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { AchievementsScreen } from "./AchievementsScreen";
import type { ResponsiveLayout } from "@mobile/lib/responsive";

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({
    canGoBack: () => false,
    back: jest.fn(),
    replace: jest.fn(),
    navigate: mockNavigate,
  }),
}));

let mockResponsive: ResponsiveLayout = {
  breakpoint: "lg",
  isTablet: true,
  isDesktop: true,
  showSidebar: true,
  windowWidth: 1280,
  mainWidth: 1040,
  contentWidth: 976,
};

jest.mock("@mobile/lib/responsive", () => ({
  useResponsiveLayout: () => mockResponsive,
  PC_CONTAINER_MAX_WIDTH: 1040,
  PC_MAIN_PADDING: 32,
  TABLET_MAIN_PADDING: 24,
}));

jest.mock("@mobile/features/achievements/useAchievements", () => ({
  useAchievements: () => ({
    data: {
      season: "2026-autumn",
      stats: { watchedCount: 412, currentStreakWeeks: 12, bestStreakWeeks: 12 },
      achievements: [
        {
          id: "watch-100",
          kind: "watch_count",
          threshold: 100,
          earned: true,
          available: true,
          progress: { current: 412, target: 100 },
        },
        {
          id: "watch-500",
          kind: "watch_count",
          threshold: 500,
          earned: false,
          available: true,
          progress: { current: 412, target: 500 },
        },
        {
          id: "streak-26",
          kind: "record_streak",
          threshold: 26,
          earned: false,
          available: true,
          progress: { current: 12, target: 26 },
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockResponsive = {
    breakpoint: "lg",
    isTablet: true,
    isDesktop: true,
    showSidebar: true,
    windowWidth: 1280,
    mainWidth: 1040,
    contentWidth: 976,
  };
});

describe("AchievementsScreen (PC layout)", () => {
  it("PC 幅ではパンくず・カテゴリカード・サマリー・「もうすぐ取れる」を表示する", async () => {
    await render(<AchievementsScreen />);

    expect(screen.getByTestId("pc-page-title")).toBeTruthy();
    expect(screen.getByTestId("achievements-summary-card")).toBeTruthy();
    expect(screen.getByTestId("achievements-nearly-earned")).toBeTruthy();
    expect(
      screen.getByTestId("achievements-nearly-earned-watch-500"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("achievements-nearly-earned-streak-26"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("achievements-category-watch_count"),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("pc-page-breadcrumb-parent"));
    expect(mockNavigate).toHaveBeenCalledWith("/(tabs)/card");
  });
});
