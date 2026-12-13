import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { useEdgeAutoScroll } from "./autoScroll";
import {
  DraggableWorkCard,
  type TierMoveDestination,
} from "./DraggableWorkCard";
import { DropZone } from "./DropZone";
import { useDropZoneRegistry } from "./dropZones";
import { TierLabelEditSheet } from "./TierLabelEditSheet";
import { WorkAddSheet } from "./WorkAddSheet";
import { useTierListStyles } from "./tierListStyles";
import { useThemeColors } from "@mobile/lib/theme";
import { useDeferredOnClosed } from "@mobile/components/ui/bottom-sheet/useDeferredOnClosed";
import { trackEvent } from "@mobile/lib/events";
import { haptics } from "@mobile/lib/haptics";
import {
  MAX_TIER_COUNT,
  MIN_TIER_COUNT,
  UNASSIGNED_LABEL,
} from "@mobile/features/tier-lists/defaults";
import {
  unassignedItems,
  itemsInTier,
  dropInsertAnchor,
} from "@mobile/features/tier-lists/board";
import {
  tierLabelFontSize,
  tierLabelTextColor,
} from "@mobile/features/tier-lists/label";
import type {
  TierAssignment,
  TierRow,
  TierItem,
} from "@mobile/features/tier-lists/types";

export type TierBoardProps = {
  header?: ReactNode;
  tiers: TierRow[];
  items: TierItem[];
  assignment: TierAssignment;
  onAssign: (
    itemId: number,
    tierKey: string | null,
    beforeItemId?: number,
  ) => void;
  onItemPress?: (item: TierItem) => void;
  onRenameTier: (tierKey: string, label: string) => void;
  onAddTier: () => void;
  onDeleteTier: (tierKey: string) => void;
  onMoveTier: (tierKey: string, direction: "up" | "down") => void;
  onAddItem?: (item: TierItem) => void;
  labelsEditable: boolean;
  trayEmptyLabel: string;
};

type DropHit = string | null | undefined;
type DropResult =
  | { kind: "none" }
  | {
      kind: "assign";
      tierKey: string | null;
      anchor?: { beforeItemId: number | undefined };
      haptic: boolean;
    };

function resolveDrop({
  itemId,
  x,
  hit,
  hitCard,
  assignment,
  boardItems,
}: {
  itemId: number;
  x: number;
  hit: DropHit;
  hitCard: { itemId: number; rect: { x: number; width: number } } | undefined;
  assignment: TierAssignment;
  boardItems: TierItem[];
}): DropResult {
  if (hit === undefined) return { kind: "none" };
  if (hit === null) {
    return { kind: "assign", tierKey: null, haptic: assignment.has(itemId) };
  }
  if (hitCard === undefined) {
    if (assignment.get(itemId) === hit) return { kind: "none" };
    return { kind: "assign", tierKey: hit, haptic: true };
  }
  const tierIds = itemsInTier(boardItems, assignment, hit).map(
    (item) => item.id,
  );
  const beforeItemId = dropInsertAnchor(
    tierIds,
    hitCard.itemId,
    x < hitCard.rect.x + hitCard.rect.width / 2,
  );
  const fromIndex = tierIds.indexOf(itemId);
  const insertIndex =
    beforeItemId === undefined ? tierIds.length : tierIds.indexOf(beforeItemId);
  if (
    fromIndex >= 0 &&
    (insertIndex === fromIndex || insertIndex === fromIndex + 1)
  ) {
    return { kind: "none" };
  }
  return {
    kind: "assign",
    tierKey: hit,
    anchor: { beforeItemId },
    haptic: true,
  };
}

function useTierBoardDrag({
  assignment,
  boardItems,
  onAssign,
}: {
  assignment: TierAssignment;
  boardItems: TierItem[];
  onAssign: TierBoardProps["onAssign"];
}) {
  const registry = useDropZoneRegistry();
  const [hoverKey, setHoverKey] = useState<DropHit>(undefined);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const draggingIdRef = useRef<number | null>(null);
  // ドラッグ中にカードのジェスチャーを作り直すとドラッグが途切れる。落下先の判定に
  // 使う値は ref で読み、handleDragEnd の参照を盤面の変化から切り離す。
  const dropContext = useRef({ assignment, boardItems });
  useEffect(() => {
    dropContext.current = { assignment, boardItems };
  });

  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportRef = useRef<ViewInstance>(null);
  const scrollCompensation = useSharedValue(0);
  const dragOwnerId = useSharedValue(-1);

  const autoScroll = useEdgeAutoScroll({
    scrollRef,
    viewportRef,
    registry,
    scrollCompensation,
    onScrolled: (x, y) => {
      const hit = registry.hitTest(x, y);
      setHoverKey((prev) => (prev === hit ? prev : hit));
    },
  });

  const handleDragMove = useCallback(
    (workId: number, x: number, y: number) => {
      if (workId !== draggingIdRef.current) return;
      autoScroll.onDragMove(x, y);
      const hit = registry.hitTest(x, y);
      setHoverKey((prev) => (prev === hit ? prev : hit));
    },
    [autoScroll, registry],
  );

  const finishDrag = useCallback(() => {
    draggingIdRef.current = null;
    dragOwnerId.set(-1);
    setHoverKey(undefined);
    setDraggingId(null);
    autoScroll.onDragEnd();
    registry.remeasureAll();
  }, [autoScroll, dragOwnerId, registry]);

  const handleDragEnd = useCallback(
    (itemId: number, x: number, y: number) => {
      if (itemId !== draggingIdRef.current) return;
      const hit = registry.hitTest(x, y);
      const hitCard =
        typeof hit === "string"
          ? registry.hitTestCard(x, y, itemId)
          : undefined;
      finishDrag();
      const drop = resolveDrop({
        itemId,
        x,
        hit,
        hitCard,
        ...dropContext.current,
      });
      if (drop.kind === "none") return;
      if (drop.haptic) haptics.impactLight();
      if (drop.anchor) {
        onAssign(itemId, drop.tierKey, drop.anchor.beforeItemId);
      } else {
        onAssign(itemId, drop.tierKey);
      }
    },
    [finishDrag, onAssign, registry],
  );

  const handleDragCancel = useCallback(
    (workId: number) => {
      if (workId !== draggingIdRef.current) return;
      finishDrag();
    },
    [finishDrag],
  );

  const handleDragStart = useCallback(
    (itemId: number) => {
      if (draggingIdRef.current !== null) return;
      draggingIdRef.current = itemId;
      dragOwnerId.set(itemId);
      setDraggingId(itemId);
      registry.remeasureAll();
      autoScroll.onDragStart();
    },
    [autoScroll, dragOwnerId, registry],
  );

  return {
    registry,
    autoScroll,
    scrollRef,
    viewportRef,
    hoverKey,
    draggingId,
    scrollCompensation,
    dragOwnerId,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleDragCancel,
  };
}

function useBoardSheets(labelsEditable: boolean) {
  const [editingTier, setEditingTier] = useState<TierRow | null>(null);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [menuItemId, setMenuItemId] = useState<number | null>(null);

  const [prevLabelsEditable, setPrevLabelsEditable] = useState(labelsEditable);
  if (prevLabelsEditable !== labelsEditable) {
    setPrevLabelsEditable(labelsEditable);
    if (!labelsEditable) {
      setEditingTier(null);
      setAddSheetOpen(false);
      setMenuItemId(null);
    }
  }

  return {
    editingTier,
    setEditingTier,
    addSheetOpen,
    setAddSheetOpen,
    menuItemId,
    setMenuItemId,
  };
}

export function TierBoard({
  header,
  tiers,
  items: boardItems,
  assignment,
  onAssign,
  onItemPress,
  onRenameTier,
  onAddTier,
  onDeleteTier,
  onMoveTier,
  onAddItem,
  labelsEditable,
  trayEmptyLabel,
}: TierBoardProps) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const {
    editingTier,
    setEditingTier,
    addSheetOpen,
    setAddSheetOpen,
    menuItemId,
    setMenuItemId,
  } = useBoardSheets(labelsEditable);

  const {
    registry,
    autoScroll,
    scrollRef,
    viewportRef,
    draggingId,
    hoverKey,
    scrollCompensation,
    dragOwnerId,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    handleDragCancel,
  } = useTierBoardDrag({ assignment, boardItems, onAssign });

  const moveDestinations = useMemo<TierMoveDestination[]>(
    () => [
      ...tiers.map((tier) => ({
        tierKey: tier.key as string | null,
        label: t("{{tier}} に移動", { tier: tier.label }),
      })),
      {
        tierKey: null,
        label: t("{{tier}} に戻す", { tier: t(UNASSIGNED_LABEL) }),
      },
    ],
    [tiers, t],
  );

  const handleCardPress = useCallback(
    (item: TierItem) => {
      setMenuItemId(item.id);
    },
    [setMenuItemId],
  );

  const renderCard = (item: TierItem, currentTierKey: string | null) => (
    <DraggableWorkCard
      key={item.id}
      item={item}
      currentTierKey={currentTierKey}
      onPress={handleCardPress}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      moveDestinations={moveDestinations}
      onMove={onAssign}
      scrollCompensation={scrollCompensation}
      scrollCompensationOwner={dragOwnerId}
      registry={currentTierKey === null ? undefined : registry}
    />
  );

  const tray = unassignedItems(boardItems, assignment);
  const menuItem =
    menuItemId === null
      ? undefined
      : boardItems.find((item) => item.id === menuItemId);

  const draggingInTray =
    draggingId !== null && tray.some((item) => item.id === draggingId);
  const draggingInBoard = draggingId !== null && !draggingInTray;
  const canAddTier = labelsEditable && tiers.length < MAX_TIER_COUNT;

  return (
    <View
      ref={viewportRef}
      style={styles.boardViewport}
      onLayout={autoScroll.measureViewport}
      collapsable={false}
    >
      <ScrollView
        ref={scrollRef}
        scrollEnabled={draggingId === null}
        onScroll={autoScroll.onScroll}
        onContentSizeChange={autoScroll.onContentSizeChange}
        onMomentumScrollEnd={registry.remeasureAll}
        onScrollEndDrag={registry.remeasureAll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {header ? <View onLayout={registry.remeasureAll}>{header}</View> : null}
        <View
          style={[styles.board, draggingInBoard && styles.draggingFront]}
          testID="tier-board"
        >
          {tiers.map((tier) => (
            <TierBoardRow
              key={tier.key}
              tier={tier}
              rowItems={itemsInTier(boardItems, assignment, tier.key)}
              draggingId={draggingId}
              highlighted={hoverKey === tier.key}
              labelsEditable={labelsEditable}
              registry={registry}
              onEditLabel={() => setEditingTier(tier)}
              renderCard={renderCard}
            />
          ))}
          <TouchableOpacity
            style={[
              styles.tierAddButton,
              !canAddTier && styles.tierAddButtonDisabled,
            ]}
            onPress={onAddTier}
            disabled={!canAddTier}
            accessibilityRole="button"
            accessibilityLabel={t("段を追加")}
            accessibilityState={{ disabled: !canAddTier }}
            testID="tier-add"
          >
            <Text style={styles.tierAddButtonText}>{t("＋ 段を追加")}</Text>
          </TouchableOpacity>
        </View>

        <TrayHeader
          count={tray.length}
          canAddItem={!!onAddItem}
          labelsEditable={labelsEditable}
          onOpenAddSheet={() => {
            trackEvent("tier_work_add_open");
            setAddSheetOpen(true);
          }}
        />
        <DropZone
          zoneKey={null}
          registry={registry}
          style={[
            styles.tray,
            hoverKey === null && styles.trayActive,
            draggingInTray && styles.draggingFront,
          ]}
          testID="tier-tray"
        >
          {tray.length === 0 ? (
            <Text style={styles.trayEmpty}>
              {boardItems.length === 0 && onAddItem
                ? t("シーズンの候補がありません。＋から作品を追加できます")
                : trayEmptyLabel}
            </Text>
          ) : null}
          {tray.map((item) => renderCard(item, null))}
        </DropZone>

        <TierEditSheet
          tiers={tiers}
          editingTier={editingTier}
          onClose={() => setEditingTier(null)}
          onRenameTier={onRenameTier}
          onDeleteTier={onDeleteTier}
          onMoveTier={onMoveTier}
        />
        {onAddItem ? (
          <WorkAddSheet
            visible={addSheetOpen}
            onClose={() => setAddSheetOpen(false)}
            onAdd={onAddItem}
            existingWorkIds={new Set(boardItems.map((item) => item.id))}
            heading={t("作品を追加")}
            description={t(
              "シーズンの候補にない作品をタイトルで検索して未分類に追加できます。\n保存対象は tier に配置した作品です",
            )}
            actionLabel={t("追加")}
            scrimAccessibilityLabel={t("作品の追加を閉じる")}
          />
        ) : null}

        <TierCardMenu
          item={menuItem}
          destinations={moveDestinations}
          assignment={assignment}
          onClose={() => setMenuItemId(null)}
          onItemPress={onItemPress}
          onAssign={onAssign}
        />
      </ScrollView>
    </View>
  );
}

function TierBoardRow({
  tier,
  rowItems,
  draggingId,
  highlighted,
  labelsEditable,
  registry,
  onEditLabel,
  renderCard,
}: {
  tier: TierRow;
  rowItems: TierItem[];
  draggingId: number | null;
  highlighted: boolean;
  labelsEditable: boolean;
  registry: ReturnType<typeof useDropZoneRegistry>;
  onEditLabel: () => void;
  renderCard: (item: TierItem, currentTierKey: string | null) => ReactNode;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const isDraggingRow = rowItems.some((item) => item.id === draggingId);
  return (
    <View
      style={[styles.tierRow, isDraggingRow && styles.draggingFront]}
      testID={`tier-row-${tier.key}`}
    >
      <TouchableOpacity
        style={[styles.tierLabelCell, { backgroundColor: tier.color }]}
        onPress={onEditLabel}
        disabled={!labelsEditable}
        accessibilityRole="button"
        accessibilityLabel={t("{{tier}} の名前を編集", {
          tier: tier.label,
        })}
        accessibilityState={{ disabled: !labelsEditable }}
        testID={`tier-label-${tier.key}`}
      >
        <Text
          style={[
            styles.tierLabelText,
            {
              fontSize: tierLabelFontSize(tier.label, 13),
              color: tierLabelTextColor(tier.color),
            },
          ]}
          numberOfLines={3}
        >
          {tier.label}
        </Text>
      </TouchableOpacity>
      <DropZone
        zoneKey={tier.key}
        registry={registry}
        style={[styles.tierDropArea, highlighted && styles.tierDropAreaActive]}
      >
        {rowItems.map((item) => renderCard(item, tier.key))}
      </DropZone>
    </View>
  );
}

function TrayHeader({
  count,
  canAddItem,
  labelsEditable,
  onOpenAddSheet,
}: {
  count: number;
  canAddItem: boolean;
  labelsEditable: boolean;
  onOpenAddSheet: () => void;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  return (
    <View style={styles.trayHeaderRow}>
      <Text style={styles.trayHeader}>
        {t("{{label}}（{{count}}）", {
          label: t(UNASSIGNED_LABEL),
          count,
        })}
      </Text>
      {canAddItem ? (
        <TouchableOpacity
          style={[
            styles.trayAddButton,
            !labelsEditable && styles.trayAddButtonDisabled,
          ]}
          onPress={onOpenAddSheet}
          disabled={!labelsEditable}
          accessibilityRole="button"
          accessibilityLabel={t("作品を検索して追加")}
          accessibilityState={{ disabled: !labelsEditable }}
          testID="tier-tray-add"
        >
          <Text style={styles.trayAddButtonText}>{t("＋ 追加")}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function TierEditSheet({
  tiers,
  editingTier,
  onClose,
  onRenameTier,
  onDeleteTier,
  onMoveTier,
}: {
  tiers: TierRow[];
  editingTier: TierRow | null;
  onClose: () => void;
  onRenameTier: TierBoardProps["onRenameTier"];
  onDeleteTier: TierBoardProps["onDeleteTier"];
  onMoveTier: TierBoardProps["onMoveTier"];
}) {
  const editingIndex = editingTier
    ? tiers.findIndex((tier) => tier.key === editingTier.key)
    : -1;
  const editing = editingIndex >= 0 ? tiers[editingIndex] : undefined;
  return (
    <TierLabelEditSheet
      visible={!!editing}
      initialValue={editing?.label ?? ""}
      canMoveUp={editingIndex > 0}
      canMoveDown={editingIndex >= 0 && editingIndex < tiers.length - 1}
      canDelete={tiers.length > MIN_TIER_COUNT}
      onMoveUp={() => {
        if (editing) onMoveTier(editing.key, "up");
      }}
      onMoveDown={() => {
        if (editing) onMoveTier(editing.key, "down");
      }}
      onDelete={() => {
        if (editing) onDeleteTier(editing.key);
      }}
      onClose={onClose}
      onSubmit={(value) => {
        if (editing) onRenameTier(editing.key, value);
      }}
    />
  );
}

function TierCardMenu({
  item,
  destinations: allDestinations,
  assignment,
  onClose,
  onItemPress,
  onAssign,
}: {
  item: TierItem | undefined;
  destinations: TierMoveDestination[];
  assignment: TierAssignment;
  onClose: () => void;
  onItemPress: TierBoardProps["onItemPress"];
  onAssign: TierBoardProps["onAssign"];
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const colors = useThemeColors();
  const currentTierKey = item ? (assignment.get(item.id) ?? null) : null;
  const destinations = allDestinations.filter(
    (destination) => destination.tierKey !== currentTierKey,
  );
  const [detailAfterClose, setDetailAfterClose] = useState<TierItem | null>(
    null,
  );
  useDeferredOnClosed(!!item, () => {
    if (!detailAfterClose) return;
    setDetailAfterClose(null);
    onItemPress?.(detailAfterClose);
  });
  return (
    <Modal
      transparent
      visible={!!item}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          alignItems: "center",
        }}
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("メニューを閉じる")}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <Pressable
          onPress={() => {}}
          accessibilityRole="none"
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            width: "100%",
            maxWidth: 560,
          }}
        >
          <View style={styles.cardMenuContent} testID="tier-card-menu">
            <Text style={styles.cardMenuTitle}>{item?.title}</Text>
            {onItemPress ? (
              <TouchableOpacity
                style={styles.cardMenuItem}
                onPress={() => {
                  if (item) setDetailAfterClose(item);
                  onClose();
                }}
                accessibilityRole="button"
                testID="tier-card-menu-detail"
              >
                <Text style={styles.cardMenuItemText}>{t("作品の詳細")}</Text>
              </TouchableOpacity>
            ) : null}
            {destinations.map((destination) => (
              <TouchableOpacity
                key={destination.tierKey ?? "unassigned"}
                style={styles.cardMenuItem}
                onPress={() => {
                  if (item) {
                    haptics.impactLight();
                    onAssign(item.id, destination.tierKey);
                  }
                  onClose();
                }}
                accessibilityRole="button"
                testID={`tier-card-menu-move-${destination.tierKey ?? "unassigned"}`}
              >
                <Text style={styles.cardMenuItemText}>{destination.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.cardMenuItem, styles.cardMenuCancel]}
              onPress={onClose}
              accessibilityRole="button"
              testID="tier-card-menu-cancel"
            >
              <Text style={styles.cardMenuItemText}>{t("キャンセル")}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </View>
    </Modal>
  );
}
