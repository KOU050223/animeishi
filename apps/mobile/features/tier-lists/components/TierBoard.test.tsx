import { act, fireEvent, render } from "@testing-library/react-native";
import {
  StyleSheet,
  Text,
  useColorScheme,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { TierBoard } from "./TierBoard";
import { colors } from "@mobile/lib/theme";
import type {
  TierAssignment,
  TierRow,
  TierItem,
} from "@mobile/features/tier-lists/types";

// @react-native/jest-preset が useColorScheme を jest.fn(() => "light")
// でモック済みのため、mockReturnValue でスキームを切り替える。
const mockUseColorScheme = jest.mocked(useColorScheme);

const setScheme = (colorScheme: "light" | "dark") =>
  mockUseColorScheme.mockReturnValue(colorScheme);

let mockDropPoint = { x: 0, y: 0 };
const mockCardRegistryHolder = new Map<
  "latest",
  import("./dropZones").DropZoneRegistry
>();
const mockCardRegistry = () => mockCardRegistryHolder.get("latest");
const mockCardRenderCounts = new Map<number, number>();
jest.mock("./DraggableWorkCard", () => {
  const { Pressable, Text: ActualText } =
    jest.requireActual<typeof import("react-native")>("react-native");
  const { memo } = jest.requireActual<typeof import("react")>("react");
  return {
    DraggableWorkCard: memo(
      ({
        item,
        onPress,
        onDragStart,
        onDragMove,
        onDragEnd,
        onDragCancel,
        registry,
      }: {
        item: TierItem;
        onDragStart: (itemId: number) => void;
        onDragMove: (itemId: number, x: number, y: number) => void;
        onDragEnd: (itemId: number, x: number, y: number) => void;
        onDragCancel: (itemId: number) => void;
        onPress?: (item: TierItem) => void;
        registry?: import("./dropZones").DropZoneRegistry;
      }) => {
        mockCardRenderCounts.set(
          item.id,
          (mockCardRenderCounts.get(item.id) ?? 0) + 1,
        );
        if (registry) mockCardRegistryHolder.set("latest", registry);
        return (
          <Pressable
            testID={`tier-card-${item.id}`}
            onPress={() => onPress?.(item)}
            onTouchStart={() => onDragStart(item.id)}
            onLongPress={() =>
              onDragEnd(item.id, mockDropPoint.x, mockDropPoint.y)
            }
            onTouchCancel={() => onDragCancel(item.id)}
            onTouchMove={() =>
              onDragMove(item.id, mockDropPoint.x, mockDropPoint.y)
            }
          >
            <ActualText>{item.title}</ActualText>
          </Pressable>
        );
      },
    ),
  };
});

// 公式の reanimated モックは useSharedValue がレンダリングごとに別オブジェクトを
// 返す（本物は同じ参照を保つ）。そのままだと盤面のドラッグ系コールバックが
// 毎回作り直され、カードの再レンダリング抑止を確かめられないため、参照を保つ
// 版に差し替える。
jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual<{
    useSharedValue: (init: unknown) => unknown;
  }>("react-native-reanimated/mock");
  const { useRef } = jest.requireActual<typeof import("react")>("react");
  return {
    ...actual,
    useSharedValue: (init: unknown) => {
      const ref = useRef<unknown>(null);
      ref.current ??= actual.useSharedValue(init);
      return ref.current;
    },
  };
});

jest.mock("./WorkAddSheet", () => {
  const { Pressable, Text: ActualText } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    WorkAddSheet: ({
      visible,
      onAdd,
      onClose,
    }: {
      visible: boolean;
      onAdd: (item: TierItem) => void;
      onClose: () => void;
    }) =>
      visible ? (
        <Pressable
          testID="work-add-sheet"
          onPress={() => onAdd({ id: 99, title: "追加作品" })}
          onLongPress={onClose}
        >
          <ActualText>sheet</ActualText>
        </Pressable>
      ) : null,
  };
});

const TIERS: TierRow[] = [
  { key: "0", label: "S", color: "#ff0000" },
  { key: "1", label: "A", color: "#ff8000" },
];

const ITEMS: TierItem[] = [
  { id: 1, title: "作品1" },
  { id: 2, title: "作品2" },
  { id: 3, title: "作品3" },
];
const ASSIGNMENT: TierAssignment = new Map([
  [1, "0"],
  [2, "1"],
]);

const boardElement = (
  props: {
    labelsEditable?: boolean;
    onAssign?: jest.Mock;
    onRenameTier?: jest.Mock;
    onAddTier?: jest.Mock;
    onDeleteTier?: jest.Mock;
    onMoveTier?: jest.Mock;
    onAddItem?: jest.Mock;
    onItemPress?: jest.Mock;
    items?: TierItem[];
    assignment?: TierAssignment;
    tiers?: TierRow[];
    header?: React.ReactNode;
  } = {},
) => (
  <TierBoard
    tiers={props.tiers ?? TIERS}
    items={props.items ?? []}
    assignment={props.assignment ?? new Map()}
    onAssign={props.onAssign ?? jest.fn()}
    onRenameTier={props.onRenameTier ?? jest.fn()}
    onAddTier={props.onAddTier ?? jest.fn()}
    onDeleteTier={props.onDeleteTier ?? jest.fn()}
    onMoveTier={props.onMoveTier ?? jest.fn()}
    onAddItem={props.onAddItem ?? jest.fn()}
    {...(props.onItemPress ? { onItemPress: props.onItemPress } : {})}
    labelsEditable={props.labelsEditable ?? true}
    trayEmptyLabel="すべて配置しました"
    header={props.header}
  />
);

const zIndexOf = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as StyleProp<ViewStyle>)?.zIndex;

const backgroundColorOf = (el: { props: { style?: unknown } }) =>
  StyleSheet.flatten(el.props.style as StyleProp<ViewStyle>)?.backgroundColor;

beforeEach(async () => {
  setScheme("light");
});

describe("TierBoard のスクロール領域", () => {
  it("上部ブロックと tier 行を同じ ScrollView 内に描く", async () => {
    const { getByTestId } = await render(
      boardElement({ header: <Text testID="tier-page-header">説明</Text> }),
    );
    const scrollViewOf = (node: ReturnType<typeof getByTestId>) => {
      let current = node.parent;
      while (current && current.type !== "RCTScrollView")
        current = current.parent;
      return current;
    };

    const headerScrollView = scrollViewOf(getByTestId("tier-page-header"));
    expect(headerScrollView).not.toBeNull();
    expect(headerScrollView).toBe(scrollViewOf(getByTestId("tier-row-0")));
  });

  it("上部ブロックの高さが変わるとドロップ先を再計測する", async () => {
    mockCardRegistryHolder.clear();
    const { getByTestId } = await render(
      boardElement({
        header: <Text testID="tier-page-header">説明</Text>,
        items: ITEMS,
        assignment: ASSIGNMENT,
      }),
    );
    const registry = mockCardRegistry()!;
    let headerHeight = 100;
    registry.registerMeasurer("0", () =>
      registry.register("0", {
        x: 0,
        y: headerHeight,
        width: 300,
        height: 100,
      }),
    );
    const headerContainer = getByTestId("tier-page-header").parent!;

    await fireEvent(headerContainer, "layout");
    expect(registry.hitTest(50, 150)).toBe("0");

    headerHeight = 180;
    await fireEvent(headerContainer, "layout");
    expect(registry.hitTest(50, 150)).toBeUndefined();
    expect(registry.hitTest(50, 230)).toBe("0");
  });
});

describe("TierBoard の配色", () => {
  it("light スキームでは未分類トレイを白系の面で描く", async () => {
    const { getByTestId } = await render(boardElement());
    expect(backgroundColorOf(getByTestId("tier-tray"))).toBe(
      colors.light.tierDropArea,
    );
  });

  it("dark スキームでは未分類トレイを暗色の面で描く", async () => {
    setScheme("dark");
    const { getByTestId } = await render(boardElement());
    expect(backgroundColorOf(getByTestId("tier-tray"))).toBe(
      colors.dark.tierDropArea,
    );
  });

  it("tier ラベルの文字色は行の背景色とのコントラストで決まる", async () => {
    const { getByTestId } = await render(boardElement());
    const labelTextColor = (testId: string) =>
      StyleSheet.flatten(
        getByTestId(testId).queryAll(
          (node) => node.props.numberOfLines === 3,
        )[0]?.props.style as StyleProp<TextStyle>,
      )?.color;
    expect(labelTextColor("tier-label-0")).toBe("#ffffff");
    expect(labelTextColor("tier-label-1")).toBe("#1f2937");
  });
});

describe("TierBoard の tier 名編集", () => {
  it("ラベルをタップすると編集シートが開く", async () => {
    const { getByTestId } = await render(boardElement());
    await fireEvent.press(getByTestId("tier-label-0"));
    expect(getByTestId("tier-label-input")).toBeTruthy();
  });

  it("シートで確定すると onRenameTier が呼ばれる", async () => {
    const onRenameTier = jest.fn();
    const { getByTestId } = await render(boardElement({ onRenameTier }));

    await fireEvent.press(getByTestId("tier-label-1"));
    await fireEvent.changeText(getByTestId("tier-label-input"), "神");
    await fireEvent.press(getByTestId("tier-label-submit"));

    expect(onRenameTier).toHaveBeenCalledWith("1", "神");
  });

  it("シートの上へ / 下へで onMoveTier が呼ばれる", async () => {
    const onMoveTier = jest.fn();
    const tiers: TierRow[] = [
      ...TIERS,
      { key: "2", label: "B", color: "#ffff00" },
    ];
    const { getByTestId } = await render(boardElement({ onMoveTier, tiers }));

    await fireEvent.press(getByTestId("tier-label-1"));
    await fireEvent.press(getByTestId("tier-move-up"));
    await fireEvent.press(getByTestId("tier-move-down"));

    expect(onMoveTier).toHaveBeenNthCalledWith(1, "1", "up");
    expect(onMoveTier).toHaveBeenNthCalledWith(2, "1", "down");
  });

  it("最上段のシートでは上へボタンが無効になる", async () => {
    const { getByTestId } = await render(boardElement());

    await fireEvent.press(getByTestId("tier-label-0"));

    expect(getByTestId("tier-move-up")).toBeDisabled();
    expect(getByTestId("tier-move-down")).not.toBeDisabled();
  });

  it("labelsEditable=false の間はラベルをタップしてもシートが開かない", async () => {
    const { getByTestId, queryByTestId } = await render(
      boardElement({ labelsEditable: false }),
    );
    await fireEvent.press(getByTestId("tier-label-0"));
    expect(queryByTestId("tier-label-input")).toBeNull();
  });

  it("編集中に labelsEditable が false になると開いているシートも閉じる", async () => {
    const { getByTestId, queryByTestId, rerender } =
      await render(boardElement());
    await fireEvent.press(getByTestId("tier-label-0"));
    expect(getByTestId("tier-label-input")).toBeTruthy();

    await rerender(boardElement({ labelsEditable: false }));
    expect(queryByTestId("tier-label-input")).toBeNull();
  });
});

describe("TierBoard の段追加", () => {
  it("盤面下部の＋ボタンで onAddTier が呼ばれる", async () => {
    const onAddTier = jest.fn();
    const { getByTestId } = await render(boardElement({ onAddTier }));

    await fireEvent.press(getByTestId("tier-add"));

    expect(onAddTier).toHaveBeenCalledTimes(1);
  });

  it("labelsEditable=false の間は段追加ボタンが無効になる", async () => {
    const onAddTier = jest.fn();
    const { getByTestId } = await render(
      boardElement({ labelsEditable: false, onAddTier }),
    );

    expect(getByTestId("tier-add")).toBeDisabled();
    await fireEvent.press(getByTestId("tier-add"));
    expect(onAddTier).not.toHaveBeenCalled();
  });

  it("段が 12 あるときは段追加ボタンが無効になる", async () => {
    const tiers: TierRow[] = Array.from({ length: 12 }, (_, i) => ({
      key: String(i),
      label: `T${i}`,
      color: "#ff0000",
    }));
    const { getByTestId } = await render(boardElement({ tiers }));

    expect(getByTestId("tier-add")).toBeDisabled();
  });
});

describe("TierBoard の作品手動追加", () => {
  it("未分類の＋ボタンをタップすると検索シートが開く", async () => {
    const { getByTestId, queryByTestId } = await render(boardElement());
    expect(queryByTestId("work-add-sheet")).toBeNull();

    await fireEvent.press(getByTestId("tier-tray-add"));
    expect(queryByTestId("work-add-sheet")).toBeTruthy();
  });

  it("シートで作品が選ばれると onAddItem に渡る", async () => {
    const onAddItem = jest.fn();
    const { getByTestId } = await render(boardElement({ onAddItem }));

    await fireEvent.press(getByTestId("tier-tray-add"));
    await fireEvent.press(getByTestId("work-add-sheet"));

    expect(onAddItem).toHaveBeenCalledWith({
      id: 99,
      title: "追加作品",
    });
  });

  it("labelsEditable=false の間は＋ボタンが無効でシートが開かない", async () => {
    const { getByTestId, queryByTestId } = await render(
      boardElement({ labelsEditable: false }),
    );
    await fireEvent.press(getByTestId("tier-tray-add"));
    expect(queryByTestId("work-add-sheet")).toBeNull();
  });

  it("シート表示中に labelsEditable が false になるとシートが閉じる", async () => {
    const { getByTestId, queryByTestId, rerender } =
      await render(boardElement());
    await fireEvent.press(getByTestId("tier-tray-add"));
    expect(queryByTestId("work-add-sheet")).toBeTruthy();

    await rerender(boardElement({ labelsEditable: false }));
    expect(queryByTestId("work-add-sheet")).toBeNull();
  });
});

describe("同じ id の重複アイテム（issue #521）", () => {
  it("同じ id が複数並んで入力されても未分類トレイに 1 件だけを描く", async () => {
    const { getByTestId, queryAllByTestId, getByText } = await render(
      boardElement({
        items: [
          { id: 1, title: "作品A" },
          { id: 2, title: "作品B" },
          { id: 1, title: "作品A" },
          { id: 1, title: "作品A" },
        ],
      }),
    );

    expect(queryAllByTestId("tier-card-1")).toHaveLength(1);
    expect(getByTestId("tier-card-2")).toBeTruthy();
    expect(getByText("未分類（2）")).toBeTruthy();
  });

  it("重複レコードの id に配置があるときは、1 件に畳んで行内に描く", async () => {
    const { queryAllByTestId } = await render(
      boardElement({
        items: [
          { id: 1, title: "作品A" },
          { id: 1, title: "作品A" },
        ],
        assignment: new Map([[1, "0"]]),
      }),
    );

    expect(queryAllByTestId("tier-card-1")).toHaveLength(1);
  });

  it("id が違えば同じタイトルでも別作品として両方を描く", async () => {
    const { getByTestId, getByText } = await render(
      boardElement({
        items: [
          { id: 1, title: "作品A" },
          { id: 2, title: "作品A" },
        ],
      }),
    );

    expect(getByTestId("tier-card-1")).toBeTruthy();
    expect(getByTestId("tier-card-2")).toBeTruthy();
    expect(getByText("未分類（2）")).toBeTruthy();
  });
});

describe("行内の並べ替え（issue #218）", () => {
  const ROW_ASSIGNMENT: TierAssignment = new Map([
    [1, "0"],
    [2, "0"],
    [3, "0"],
  ]);
  const BOARD_ITEMS: TierItem[] = [...ITEMS, { id: 4, title: "作品4" }];

  function setupDropGeometry() {
    const registry = mockCardRegistry();
    if (!registry) throw new Error("registry がカードから渡されていません");
    registry.register("0", { x: 0, y: 0, width: 300, height: 130 });
    registry.register("1", { x: 0, y: 130, width: 300, height: 130 });
    registry.register(null, { x: 0, y: 260, width: 300, height: 130 });
    registry.registerCard(1, { x: 0, y: 4, width: 60, height: 116 });
    registry.registerCard(2, { x: 64, y: 4, width: 60, height: 116 });
    registry.registerCard(3, { x: 128, y: 4, width: 60, height: 116 });
  }

  async function renderDropBoard(onAssign = jest.fn()) {
    const utils = await render(
      boardElement({
        items: BOARD_ITEMS,
        assignment: ROW_ASSIGNMENT,
        onAssign,
      }),
    );
    return { ...utils, onAssign };
  }

  const dropAt = (x: number, y: number) => {
    mockDropPoint = { x, y };
  };

  it("同じ行の別カードの前半に落とすと、そのカードの直前に挿入される", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-3");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(10, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(3, "0", 1);
  });

  it("直後のカードの前半に落とすなど、順序が変わらないドロップでは onAssign を呼ばない", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(80, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).not.toHaveBeenCalled();
  });

  it("末尾のカードを直前のカードの後半に落としても配置は変わらない", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-3");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(110, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).not.toHaveBeenCalled();
  });

  it("カードの後半に落とすと、次のカードの直前に挿入される", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(110, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(1, "0", 3);
  });

  it("末尾カードの後半に落とすと行の末尾に追加される", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(170, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(1, "0", undefined);
  });

  it("自分の元の位置に落としても配置は変わらない", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(30, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).not.toHaveBeenCalled();
  });

  it("行内の余白（カード無し）に落としても、同じ行なら配置は変わらない", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(250, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).not.toHaveBeenCalled();
  });

  it("別の行のカードの上に落とすと、その位置に挿入される", async () => {
    const assignment: TierAssignment = new Map([
      [1, "0"],
      [2, "0"],
      [3, "0"],
      [4, "1"],
    ]);
    const onAssign = jest.fn();
    const { getByTestId } = await render(
      boardElement({ items: BOARD_ITEMS, assignment, onAssign }),
    );
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    mockCardRegistry()!.registerCard(4, {
      x: 0,
      y: 134,
      width: 60,
      height: 116,
    });

    dropAt(20, 180);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(1, "1", 4);
  });

  it("別の行のカード以外の場所に落とすと従来通り末尾に追加される", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(250, 180);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(1, "1");
  });

  it("トレイのカードを行内のカードの前に落とすと、その位置に挿入される", async () => {
    const { getByTestId, onAssign } = await renderDropBoard();
    const card = getByTestId("tier-card-4");
    await fireEvent(card, "touchStart");
    setupDropGeometry();
    dropAt(80, 50);
    await fireEvent(card, "longPress");

    expect(onAssign).toHaveBeenCalledWith(4, "0", 2);
  });
});

describe("カードタップの移動メニュー", () => {
  it("tier 内のカードをタップすると現在位置を除く移動先メニューが開く", async () => {
    const { getByTestId, queryByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    await fireEvent.press(getByTestId("tier-card-1"));

    expect(getByTestId("tier-card-menu")).toBeTruthy();
    expect(queryByTestId("tier-card-menu-move-0")).toBeNull();
    expect(getByTestId("tier-card-menu-move-1")).toBeTruthy();
    expect(getByTestId("tier-card-menu-move-unassigned")).toBeTruthy();
  });

  it("メニューの移動先を選ぶと末尾への移動として onAssign を呼ぶ", async () => {
    const onAssign = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT, onAssign }),
    );

    await fireEvent.press(getByTestId("tier-card-1"));
    await fireEvent.press(getByTestId("tier-card-menu-move-1"));

    expect(onAssign).toHaveBeenCalledWith(1, "1");
    expect(queryByTestId("tier-card-menu")).toBeNull();
  });

  it("未分類カードのメニューには未分類へ戻す項目を出さない", async () => {
    const { getByTestId, queryByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    await fireEvent.press(getByTestId("tier-card-3"));

    expect(getByTestId("tier-card-menu-move-0")).toBeTruthy();
    expect(getByTestId("tier-card-menu-move-1")).toBeTruthy();
    expect(queryByTestId("tier-card-menu-move-unassigned")).toBeNull();
  });

  it("onItemPress があるボードでは、メニューを閉じ切ってから作品詳細を開く", async () => {
    const onItemPress = jest.fn();
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT, onItemPress }),
    );

    await fireEvent.press(getByTestId("tier-card-1"));
    await fireEvent.press(getByTestId("tier-card-menu-detail"));
    expect(onItemPress).not.toHaveBeenCalled();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(onItemPress).toHaveBeenCalledWith(ITEMS[0]);
  });
});

describe("ドラッグ中カードの重なり順", () => {
  it("tier 内のカードをドラッグ中は、その行と盤面が最前面になる", async () => {
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    await fireEvent(getByTestId("tier-card-1"), "touchStart");

    expect(zIndexOf(getByTestId("tier-row-0"))).toBeGreaterThan(0);
    expect(zIndexOf(getByTestId("tier-row-1")) ?? 0).toBe(0);
    expect(zIndexOf(getByTestId("tier-board"))).toBeGreaterThan(0);
  });

  it("未分類トレイのカードをドラッグ中は、トレイが最前面になる", async () => {
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    await fireEvent(getByTestId("tier-card-3"), "touchStart");

    expect(zIndexOf(getByTestId("tier-tray"))).toBeGreaterThan(0);
  });

  it("ドラッグがキャンセルされても元の重なり順に戻る", async () => {
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    await fireEvent(card, "touchCancel");

    expect(zIndexOf(getByTestId("tier-row-0")) ?? 0).toBe(0);
    expect(zIndexOf(getByTestId("tier-board")) ?? 0).toBe(0);
  });

  it("ドラッグ終了後は元の重なり順に戻る", async () => {
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );

    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    await fireEvent(card, "longPress");

    expect(zIndexOf(getByTestId("tier-row-0")) ?? 0).toBe(0);
    expect(zIndexOf(getByTestId("tier-board")) ?? 0).toBe(0);
  });
});

describe("TierBoard のドラッグ中の再レンダリング", () => {
  it("ドラッグ開始で盤面が描き直されても掴んでいないカードは再レンダリングしない", async () => {
    mockCardRenderCounts.clear();
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );
    const before = new Map(mockCardRenderCounts);

    await fireEvent(getByTestId("tier-card-1"), "touchStart");

    expect(mockCardRenderCounts).toEqual(before);
  });

  it("ドラッグ中にハイライトする行が変わっても掴んでいないカードは再レンダリングしない", async () => {
    mockCardRenderCounts.clear();
    const { getByTestId } = await render(
      boardElement({ items: ITEMS, assignment: ASSIGNMENT }),
    );
    const card = getByTestId("tier-card-1");
    await fireEvent(card, "touchStart");
    const registry = mockCardRegistry();
    if (!registry) throw new Error("registry がカードから渡されていません");
    registry.register(null, { x: 0, y: 260, width: 300, height: 130 });
    const before = new Map(mockCardRenderCounts);

    mockDropPoint = { x: 50, y: 300 };
    await fireEvent(card, "touchMove");

    expect(backgroundColorOf(getByTestId("tier-tray"))).toBe(
      colors.light.tierDropAreaActive,
    );
    expect(mockCardRenderCounts).toEqual(before);
  });
});
