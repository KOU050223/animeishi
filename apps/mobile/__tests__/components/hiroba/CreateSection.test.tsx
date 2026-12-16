import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { CreateSection } from "@mobile/components/hiroba/CreateSection";
import type { MergedTierListItem } from "@mobile/features/tier-lists/useMergedTierLists";
import { featureFlags } from "@mobile/lib/featureFlags";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

let mockTierItems: MergedTierListItem[] = [];
jest.mock("@mobile/features/tier-lists/useMergedTierLists", () => {
  const actual = jest.requireActual(
    "@mobile/features/tier-lists/useMergedTierLists",
  );
  return {
    ...actual,
    useMergedTierLists: () => ({
      items: mockTierItems,
      isLoading: false,
      isError: false,
    }),
  };
});

let mockWorkLists:
  | {
      id: number;
      title: string;
      itemCount: number;
      shareToken: string | null;
      isPublic: boolean;
    }[]
  | undefined;
jest.mock("@mobile/features/work-lists/useWorkLists", () => ({
  useWorkLists: () => ({
    data: mockWorkLists,
    isLoading: false,
    isError: false,
  }),
}));

let mockPickerProps: {
  visible: boolean;
  onSelect: (work: { id: number; title: string }) => void;
} | null = null;
jest.mock(
  "@mobile/features/tier-lists/components/CharacterTierWorkPicker",
  () => ({
    CharacterTierWorkPicker: (props: NonNullable<typeof mockPickerProps>) => {
      mockPickerProps = props;
      return null;
    },
  }),
);

beforeEach(async () => {
  jest.clearAllMocks();
  Object.defineProperty(featureFlags, "characterTierList", { value: true });
  Object.defineProperty(featureFlags, "customTierList", { value: true });
  mockTierItems = [];
  mockWorkLists = [];
  mockPickerProps = null;
});

describe("CreateSection", () => {
  it("フラグがすべて無効なら Tier 表と作品リストの 2 タイルを出す", async () => {
    Object.defineProperty(featureFlags, "characterTierList", { value: false });
    Object.defineProperty(featureFlags, "customTierList", { value: false });
    await render(<CreateSection />);

    expect(screen.getByText("Tier 表")).toBeTruthy();
    expect(screen.getByText("作品リスト")).toBeTruthy();
    expect(screen.queryByTestId("hiroba-create-character-tier")).toBeNull();
    expect(screen.queryByTestId("hiroba-create-custom-tier")).toBeNull();
  });

  it("4 つの作成導線が対応する編集画面へ遷移する", async () => {
    await render(<CreateSection />);

    await fireEvent.press(screen.getByTestId("hiroba-create-work-tier"));
    expect(mockPush).toHaveBeenCalledWith("/tier-list");

    await fireEvent.press(screen.getByTestId("hiroba-create-custom-tier"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "custom" },
    });

    await fireEvent.press(screen.getByTestId("hiroba-create-work-list"));
    expect(mockPush).toHaveBeenCalledWith("/work-list");
  });

  it("キャラ Tier は作品ピッカーを開き、選択で編集画面へ遷移する", async () => {
    await render(<CreateSection />);

    await fireEvent.press(screen.getByTestId("hiroba-create-character-tier"));
    expect(mockPickerProps?.visible).toBe(true);

    await act(() => mockPickerProps?.onSelect({ id: 99, title: "選んだ作品" }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "99", workTitle: "選んだ作品" },
    });
    expect(mockPickerProps?.visible).toBe(false);
  });

  it("AI 視聴傾向分析の入口は出さない（issue #1016）", async () => {
    await render(<CreateSection />);

    expect(screen.queryByTestId("hiroba-analysis-card")).toBeNull();
    expect(screen.queryByText("AI 視聴傾向分析")).toBeNull();
  });

  it("「すべて（n）」で Tier 表・作品リストのハブ画面へ遷移し、新しい 3 件だけ出す", async () => {
    mockTierItems = [
      {
        key: "season-1",
        kind: "season",
        id: 1,
        season: "2026-autumn",
        annictWorkId: null,
        title: "秋アニメ",
        itemCount: 24,
        shared: false,
        isPublic: true,
        updatedAt: "2026-11-04T00:00:00Z",
      },
      {
        key: "season-2",
        kind: "season",
        id: 2,
        season: "2026-summer",
        annictWorkId: null,
        title: "夏アニメ",
        itemCount: 31,
        shared: true,
        isPublic: false,
        updatedAt: "2026-11-03T00:00:00Z",
      },
      {
        key: "season-3",
        kind: "season",
        id: 3,
        season: "2026-spring",
        annictWorkId: null,
        title: "春アニメ",
        itemCount: 18,
        shared: false,
        isPublic: false,
        updatedAt: "2026-11-02T00:00:00Z",
      },
      {
        key: "season-4",
        kind: "season",
        id: 4,
        season: "2026-winter",
        annictWorkId: null,
        title: "冬アニメ（4件目）",
        itemCount: 10,
        shared: false,
        isPublic: false,
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ];
    mockWorkLists = [
      {
        id: 1,
        title: "リスト1",
        itemCount: 0,
        shareToken: null,
        isPublic: true,
      },
      {
        id: 2,
        title: "リスト2",
        itemCount: 5,
        shareToken: "tok",
        isPublic: false,
      },
      {
        id: 3,
        title: "リスト3",
        itemCount: 2,
        shareToken: null,
        isPublic: false,
      },
      {
        id: 4,
        title: "リスト4（4件目）",
        itemCount: 9,
        shareToken: null,
        isPublic: false,
      },
    ];
    await render(<CreateSection />);

    expect(screen.getAllByText("すべて（4）")).toHaveLength(2);
    expect(screen.getByText("秋アニメ")).toBeTruthy();
    expect(screen.getByText("夏アニメ")).toBeTruthy();
    expect(screen.getByText("春アニメ")).toBeTruthy();
    expect(screen.queryByText("冬アニメ（4件目）")).toBeNull();

    expect(screen.getByText("リスト1")).toBeTruthy();
    expect(screen.getByText("リスト2")).toBeTruthy();
    expect(screen.getByText("リスト3")).toBeTruthy();
    expect(screen.queryByText("リスト4（4件目）")).toBeNull();

    await fireEvent.press(screen.getByTestId("hiroba-tier-rail-see-all"));
    expect(mockPush).toHaveBeenCalledWith("/tier-lists");

    await fireEvent.press(screen.getByTestId("hiroba-work-list-rail-see-all"));
    expect(mockPush).toHaveBeenCalledWith("/work-lists");
  });

  it("Tier 表の各行が種類に応じた編集画面を開く", async () => {
    mockTierItems = [
      {
        key: "season-11",
        kind: "season",
        id: 11,
        season: "2026-spring",
        annictWorkId: null,
        title: "春の表",
        itemCount: 12,
        shared: false,
        isPublic: false,
        updatedAt: "2026-05-01T00:00:00Z",
      },
      {
        key: "character-12",
        kind: "character",
        id: 12,
        season: null,
        annictWorkId: 42,
        title: "キャラの表",
        itemCount: 8,
        shared: false,
        isPublic: false,
        updatedAt: "2026-04-01T00:00:00Z",
      },
      {
        key: "custom-5",
        kind: "custom",
        id: 5,
        season: null,
        annictWorkId: null,
        title: "自由の表",
        itemCount: 6,
        shared: false,
        isPublic: false,
        updatedAt: "2026-03-01T00:00:00Z",
      },
    ];
    await render(<CreateSection />);

    expect(screen.getByText("12 作品")).toBeTruthy();
    expect(screen.getByText("8 キャラ")).toBeTruthy();
    expect(screen.getByText("6 作品")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("hiroba-tier-item-season-11"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { season: "2026-spring" },
    });

    await fireEvent.press(screen.getByTestId("hiroba-tier-item-character-12"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "42" },
    });

    await fireEvent.press(screen.getByTestId("hiroba-tier-item-custom-5"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "custom", id: "5" },
    });
  });

  it("作品リストの各行が編集画面を開き、件数と公開状態を表示する", async () => {
    mockWorkLists = [
      {
        id: 7,
        title: "必修アニメ",
        itemCount: 12,
        shareToken: null,
        isPublic: true,
      },
      {
        id: 8,
        title: "泣ける最終回",
        itemCount: 5,
        shareToken: "share-token",
        isPublic: false,
      },
      {
        id: 9,
        title: "下書きリスト",
        itemCount: 0,
        shareToken: null,
        isPublic: false,
      },
    ];
    await render(<CreateSection />);

    expect(screen.getByText("必修アニメ")).toBeTruthy();
    expect(screen.getByText("12 作品")).toBeTruthy();
    expect(screen.getByText("公開")).toBeTruthy();
    expect(screen.getByText("リンク共有")).toBeTruthy();
    expect(screen.getByText("非公開")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("hiroba-work-list-item-7"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/work-list",
      params: { id: "7" },
    });
  });

  it("Tier 表の各行に公開・リンク共有・非公開を表示する", async () => {
    mockTierItems = [
      {
        key: "season-11",
        kind: "season",
        id: 11,
        season: "2026-fall",
        annictWorkId: null,
        title: "作品",
        itemCount: 24,
        shared: true,
        isPublic: false,
        updatedAt: "2026-11-01",
      },
      {
        key: "character-12",
        kind: "character",
        id: 12,
        season: null,
        annictWorkId: 42,
        title: "キャラ",
        itemCount: 15,
        shared: false,
        isPublic: true,
        updatedAt: "2026-11-02",
      },
      {
        key: "custom-5",
        kind: "custom",
        id: 5,
        season: null,
        annictWorkId: null,
        title: "自由",
        itemCount: 3,
        shared: false,
        isPublic: false,
        updatedAt: "2026-11-03",
      },
    ];
    await render(<CreateSection />);
    expect(screen.getByText("公開")).toBeTruthy();
    expect(screen.getByText("リンク共有")).toBeTruthy();
    expect(screen.getByText("非公開")).toBeTruthy();
  });
});
