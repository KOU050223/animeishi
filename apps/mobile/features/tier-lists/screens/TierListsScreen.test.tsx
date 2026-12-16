import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import TierListsScreen from "@mobile/app/tier-lists";
import { confirm } from "@mobile/lib/dialog";
import { featureFlags } from "@mobile/lib/featureFlags";
import type { MergedTierListItem } from "@mobile/features/tier-lists/useMergedTierLists";

const mockPush = jest.fn();
const mockBack = jest.fn();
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
    push: mockPush,
    back: mockBack,
    replace: jest.fn(),
    canGoBack: () => true,
  }),
}));

jest.mock("@mobile/lib/dialog", () => ({
  alert: jest.fn(),
  confirm: jest.fn(),
}));

function setTierFlags(character: boolean, custom: boolean) {
  Object.defineProperty(featureFlags, "characterTierList", {
    value: character,
  });
  Object.defineProperty(featureFlags, "customTierList", { value: custom });
}

let mockItems: MergedTierListItem[] = [];
let mockListsLoading = false;
jest.mock("@mobile/features/tier-lists/useMergedTierLists", () => {
  const actual = jest.requireActual(
    "@mobile/features/tier-lists/useMergedTierLists",
  );
  return {
    ...actual,
    useMergedTierLists: () => ({
      items: mockItems,
      isLoading: mockListsLoading,
      isError: false,
    }),
  };
});

const mockRemove = jest.fn();
jest.mock("@mobile/features/tier-lists/useTierList", () => ({
  useDeleteTierList: () => ({ mutateAsync: mockRemove }),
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

function item(
  partial: Partial<MergedTierListItem> &
    Pick<MergedTierListItem, "key" | "kind" | "id" | "title">,
): MergedTierListItem {
  return {
    season: null,
    annictWorkId: null,
    itemCount: 0,
    shared: false,
    isPublic: false,
    updatedAt: "2026-03-01T00:00:00Z",
    ...partial,
  };
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockItems = [];
  mockListsLoading = false;
  mockPickerProps = null;
  setTierFlags(false, false);
  mockRemove.mockResolvedValue({});
});

describe("TierListsScreen", () => {
  it("機能フラグが無効なときは「シーズンから作る」だけを出す", async () => {
    await render(<TierListsScreen />);

    expect(screen.getByTestId("tier-lists-create-season")).toBeTruthy();
    expect(screen.queryByTestId("tier-lists-create-character")).toBeNull();
    expect(screen.queryByTestId("tier-lists-create-custom")).toBeNull();
  });

  it("機能フラグが有効なときは作成方法の 3 択を出す", async () => {
    setTierFlags(true, true);
    await render(<TierListsScreen />);

    expect(screen.getByTestId("tier-lists-create-season")).toBeTruthy();
    expect(screen.getByTestId("tier-lists-create-character")).toBeTruthy();
    expect(screen.getByTestId("tier-lists-create-custom")).toBeTruthy();
  });

  it("「シーズンから作る」でシーズン版の編集画面へ遷移する", async () => {
    await render(<TierListsScreen />);

    await fireEvent.press(screen.getByTestId("tier-lists-create-season"));
    expect(mockPush).toHaveBeenCalledWith("/tier-list");
  });

  it("「テーマを決めて自由に作る」で自由作成の編集画面へ遷移する", async () => {
    setTierFlags(false, true);
    await render(<TierListsScreen />);

    await fireEvent.press(screen.getByTestId("tier-lists-create-custom"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "custom" },
    });
  });

  it("「キャラクターで作る」は作品ピッカーを開き、選択で編集画面へ遷移する", async () => {
    setTierFlags(true, false);
    await render(<TierListsScreen />);

    await fireEvent.press(screen.getByTestId("tier-lists-create-character"));
    expect(mockPickerProps?.visible).toBe(true);

    await act(() =>
      mockPickerProps?.onSelect({ id: 123, title: "テスト作品" }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "123", workTitle: "テスト作品" },
    });
    expect(mockPickerProps?.visible).toBe(false);
  });

  it("3 種類の作成済み tier 表を一覧表示し、行タップで各編集画面を開く", async () => {
    mockItems = [
      item({
        key: "season-11",
        kind: "season",
        id: 11,
        season: "2026-spring",
        title: "2026年春アニメ Tier",
        updatedAt: "2026-05-01T00:00:00Z",
      }),
      item({
        key: "character-12",
        kind: "character",
        id: 12,
        annictWorkId: 42,
        title: "テスト作品 キャラクターTier",
        updatedAt: "2026-04-01T00:00:00Z",
      }),
      item({
        key: "custom-5",
        kind: "custom",
        id: 5,
        title: "この作家の作品",
        updatedAt: "2026-03-01T00:00:00Z",
      }),
    ];
    await render(<TierListsScreen />);

    expect(screen.getByText("2026年春アニメ Tier")).toBeTruthy();
    expect(screen.getByText("テスト作品 キャラクターTier")).toBeTruthy();
    expect(screen.getByText("この作家の作品")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("tier-lists-item-season-11"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { season: "2026-spring" },
    });

    await fireEvent.press(screen.getByTestId("tier-lists-item-character-12"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "character", workId: "42" },
    });

    await fireEvent.press(screen.getByTestId("tier-lists-item-custom-5"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/tier-list",
      params: { kind: "custom", id: "5" },
    });
  });

  it("共有トークンがある表には「リンク共有中」を出す", async () => {
    mockItems = [
      item({
        key: "custom-3",
        kind: "custom",
        id: 3,
        title: "表",
        shared: true,
      }),
    ];
    await render(<TierListsScreen />);
    expect(screen.getByText("リンク共有中")).toBeTruthy();
  });

  it("公開設定した表には「公開中」を出す", async () => {
    mockItems = [
      item({
        key: "custom-3",
        kind: "custom",
        id: 3,
        title: "公開の表",
        isPublic: true,
      }),
      item({
        key: "season-4",
        kind: "season",
        id: 4,
        season: "2026-spring",
        title: "共有も公開もしている表",
        shared: true,
        isPublic: true,
        updatedAt: "2026-05-01T00:00:00Z",
      }),
    ];
    await render(<TierListsScreen />);
    expect(screen.getByText("ひろばに公開中")).toBeTruthy();
    expect(screen.getByText("リンク共有中 ・ ひろばに公開中")).toBeTruthy();
  });

  it("削除は確認ダイアログの承認後に、id とスコープで削除を実行する", async () => {
    mockItems = [
      item({ key: "custom-3", kind: "custom", id: 3, title: "消す表" }),
      item({
        key: "season-6",
        kind: "season",
        id: 6,
        season: "2026-winter",
        title: "冬の表",
      }),
      item({
        key: "character-7",
        kind: "character",
        id: 7,
        annictWorkId: 9,
        title: "キャラの表",
      }),
    ];
    const mockConfirm = jest.mocked(confirm);
    mockConfirm.mockImplementation((_t, _m, onConfirm) => onConfirm());
    await render(<TierListsScreen />);

    await fireEvent.press(screen.getByTestId("tier-lists-delete-custom-3"));
    expect(mockConfirm).toHaveBeenCalledWith(
      "この Tier 表を削除しますか？",
      expect.stringContaining("消す表"),
      expect.any(Function),
      expect.objectContaining({ destructive: true }),
    );
    expect(mockRemove).toHaveBeenCalledWith({ id: 3, scope: undefined });

    await fireEvent.press(screen.getByTestId("tier-lists-delete-season-6"));
    expect(mockRemove).toHaveBeenCalledWith({
      id: 6,
      scope: { kind: "season", season: "2026-winter" },
    });

    await fireEvent.press(screen.getByTestId("tier-lists-delete-character-7"));
    expect(mockRemove).toHaveBeenCalledWith({
      id: 7,
      scope: { kind: "character", annictWorkId: 9 },
    });
  });
});
