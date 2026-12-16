import React from "react";
import { Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import LibraryScreen from "@mobile/app/(tabs)/library/index";
import { colors } from "@mobile/lib/theme/colors";

let mockParams: {
  section?: string;
  q?: string;
  season?: string;
  nav?: string;
} = {};
const mockSetParams = jest.fn((p: Record<string, string>) => {
  mockParams = { ...mockParams, ...p };
});
const mockPush = jest.fn();
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 96,
}));
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ setParams: mockSetParams, push: mockPush }),
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { headerRight?: () => React.ReactNode };
    }) => {
      return options?.headerRight ? options.headerRight() : null;
    },
  },
}));

let mockDanimeImportEnabled = true;
jest.mock("@mobile/lib/featureFlags/useDanimeImportEnabled", () => ({
  useDanimeImportEnabled: () => mockDanimeImportEnabled,
}));

jest.mock(
  "@mobile/features/watch-history/components/WatchHistoryShareSection",
  () => ({
    WatchHistoryShareSection: () => {
      const ActualReact = require("react");
      const { Text } = require("react-native");
      return ActualReact.createElement(Text, {
        testID: "watch-history-share-section",
      });
    },
  }),
);

const mockAnimeSectionCalls: {
  initialQuery?: string;
  initialSeason?: string;
  listResetKey?: string;
}[] = [];
jest.mock("@mobile/features/works/components/AnimeSection", () => ({
  AnimeSection: (props: {
    initialQuery?: string;
    initialSeason?: string;
    listResetKey?: string;
  }) => {
    mockAnimeSectionCalls.push(props);
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-anime" });
  },
}));
jest.mock(
  "@mobile/features/watch-history/components/WatchHistorySection",
  () => ({
    WatchHistorySection: () => {
      const ActualReact = require("react");
      const { Text } = require("react-native");
      return ActualReact.createElement(Text, { testID: "section-history" });
    },
  }),
);
jest.mock("@mobile/features/favorites/components/FavoritesSection", () => ({
  FavoritesSection: () => {
    const ActualReact = require("react");
    const { Text } = require("react-native");
    return ActualReact.createElement(Text, { testID: "section-favorites" });
  },
}));

beforeEach(() => {
  mockParams = {};
  mockDanimeImportEnabled = true;
  mockAnimeSectionCalls.length = 0;
  mockSetParams.mockClear();
  mockPush.mockClear();
  Object.defineProperty(Platform, "OS", { value: "ios" });
});

describe("LibraryScreen", () => {
  it("初期表示はアニメセクション", async () => {
    await render(<LibraryScreen />);

    expect(screen.getByTestId("section-anime")).toBeTruthy();
    expect(screen.queryByTestId("section-history")).toBeNull();
    expect(screen.queryByTestId("section-favorites")).toBeNull();
  });

  it("セグメント操作は URL の section を更新して切り替わる", async () => {
    const { rerender } = await render(<LibraryScreen />);

    await fireEvent.press(screen.getByTestId("library-section-history"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "history" });
    await rerender(<LibraryScreen />);
    expect(screen.getByTestId("section-history")).toBeTruthy();
    expect(screen.queryByTestId("section-anime")).toBeNull();

    await fireEvent.press(screen.getByTestId("library-section-favorites"));
    expect(mockSetParams).toHaveBeenCalledWith({ section: "favorites" });
    await rerender(<LibraryScreen />);
    expect(screen.getByTestId("section-favorites")).toBeTruthy();
    expect(screen.queryByTestId("section-history")).toBeNull();
  });

  it("?section=history で視聴履歴セクションを開く", async () => {
    mockParams = { section: "history" };
    await render(<LibraryScreen />);

    expect(screen.getByTestId("section-history")).toBeTruthy();
  });

  it("?section=favorites で推しセクションを開く", async () => {
    mockParams = { section: "favorites" };
    await render(<LibraryScreen />);

    expect(screen.getByTestId("section-favorites")).toBeTruthy();
  });

  it("未知の section 値は無視してアニメセクションを開く", async () => {
    mockParams = { section: "unknown" };
    await render(<LibraryScreen />);

    expect(screen.getByTestId("section-anime")).toBeTruthy();
  });

  it("?season=&nav= で開くと AnimeSection にシーズンと遷移ごとに変わる再マウント用キーを渡す（issue #535）", async () => {
    mockParams = { section: "anime", season: "2025-winter", nav: "123" };
    await render(<LibraryScreen />);

    expect(screen.getByTestId("section-anime")).toBeTruthy();
    expect(mockAnimeSectionCalls.at(-1)).toEqual({
      initialQuery: undefined,
      initialSeason: "2025-winter",
      listResetKey: "|2025-winter|123",
    });
  });

  it.each(["anime", "history", "favorites"] as const)(
    "背景色はセクションによらずテーマの標準背景色（section=%s）",
    async (section) => {
      mockParams = { section };
      await render(<LibraryScreen />);

      expect(screen.getByTestId("library-screen")).toHaveStyle({
        backgroundColor: colors.light.background,
      });
    },
  );

  it.each(["anime", "history", "favorites"] as const)(
    "ヘッダー右の ⋯ メニューから dアニメ取り込みと AI 共有 URL を開ける（section=%s）",
    async (section) => {
      mockParams = { section };
      await render(<LibraryScreen />);

      await fireEvent.press(screen.getByTestId("library-more-menu-button"));

      expect(screen.getByTestId("library-more-menu-sheet")).toBeTruthy();
      expect(screen.getByTestId("watch-history-share-section")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("danime-import-button"));
      expect(mockPush).toHaveBeenCalledWith("/danime-import");
    },
  );

  it("dアニメ取り込みフラグが無効ならメニューに取り込み行を出さない", async () => {
    mockDanimeImportEnabled = false;
    await render(<LibraryScreen />);

    await fireEvent.press(screen.getByTestId("library-more-menu-button"));

    expect(screen.queryByTestId("danime-import-button")).toBeNull();
    expect(screen.getByTestId("watch-history-share-section")).toBeTruthy();
  });

  it("透過ヘッダー分の上端余白を取る（iOS）", async () => {
    await render(<LibraryScreen />);

    expect(screen.getByTestId("library-screen")).toHaveStyle({
      paddingTop: 96,
    });
  });

  it("不透明ヘッダーの Android では上端余白を取らない", async () => {
    Object.defineProperty(Platform, "OS", { value: "android" });
    await render(<LibraryScreen />);

    expect(screen.getByTestId("library-screen")).toHaveStyle({
      paddingTop: 0,
    });
  });
});
