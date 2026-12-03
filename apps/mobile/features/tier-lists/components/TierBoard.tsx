import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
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
import { useThemeColors } from "@/lib/theme";
import { trackEvent } from "@/lib/events";
import { haptics } from "@/lib/haptics";
import {
  MAX_TIER_COUNT,
  MIN_TIER_COUNT,
  UNASSIGNED_LABEL,
} from "@/features/tier-lists/defaults";
import {
  mergeBoardItems,
  unassignedItems,
  itemsInTier,
  dropInsertAnchor,
} from "@/features/tier-lists/board";
import {
  tierLabelFontSize,
  tierLabelTextColor,
} from "@/features/tier-lists/label";
import type {
  TierAssignment,
  TierRow,
  TierItem,
} from "@/features/tier-lists/types";

export type TierBoardProps = {
  header?: ReactNode;
  tiers: TierRow[];
  items: TierItem[];
  assignment: TierAssignment;
  /**
   * ドロップ確定時。tierKey が null なら未分類トレイへ戻す。
   * beforeItemId は行内の挿入位置（このアイテムの直前に置く）。
   * 省略時はその行の末尾に追加する（issue #218）。
   */
  onAssign: (
    itemId: number,
    tierKey: string | null,
    beforeItemId?: number,
  ) => void;
  onItemPress?: (item: TierItem) => void;
  /** tier 名の編集確定時。呼び出し側で tiers を差し替える。 */
  onRenameTier: (tierKey: string, label: string) => void;
  onAddTier: () => void;
  onDeleteTier: (tierKey: string) => void;
  onMoveTier: (tierKey: string, direction: "up" | "down") => void;
  /**
   * 検索シートで選ばれたアイテムを未分類トレイへ追加するとき。
   * 呼び出し側で items に追加する（既にある id は無視する想定）。
   * 省略したボードでは＋ボタン自体を出さない（キャラクター tier 表は
   * 対象が作品のキャスト固定なので追加シートを持たない）。
   */
  onAddItem?: (item: TierItem) => void;
  /**
   * 盤面の編集（tier 名・作品の追加）を受け付けるか。false の間は
   * ラベルのタップと＋ボタンを無効化し、開いているシートも閉じる
   * （共有処理中など、編集が捨てられる局面で使う）。
   */
  labelsEditable: boolean;
  /** 未分類トレイが空のときに出す文言（作品/キャラクターで呼び出し側が指定）。 */
  trayEmptyLabel: string;
};

type DropHit = string | null | undefined;
type DropResult =
  | { kind: "none" }
  | {
      kind: "assign";
      tierKey: string | null;
      /** カードの上に落としたときだけ持つ挿入位置（undefined は行末）。 */
      anchor?: { beforeItemId: number | undefined };
      haptic: boolean;
    };

/**
 * 離した位置から配置の変更を決める。hit は行（null は未分類トレイ、
 * undefined は盤面の外）、hitCard は指の下のカード。
 */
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
  // どの行にも当たらなかった（盤面の外で離した）なら配置は変えない。
  if (hit === undefined) return { kind: "none" };
  // 未分類トレイは順序を持たないため、そのまま未配置へ戻す。
  // すでに未配置のカードをトレイに戻すだけでは配置が変わらないため鳴らさない。
  if (hit === null) {
    return { kind: "assign", tierKey: null, haptic: assignment.has(itemId) };
  }
  // 指の下のカードの前半ならそのカードの前、後半なら次のカードの前に
  // 挿入する（issue #218）。
  if (hitCard === undefined) {
    // カード以外（カードの隙間・行末の余白・掴んでいたカードの元の位置）に
    // 落とした。同じ行なら位置は変えず（元の場所に戻しただけで末尾に
    // 飛ばさない）、別の行なら従来通り末尾へ追加する。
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
  // 挿入位置が今の位置かその直後（直後のカードの前半・自分が末尾での
  // 末尾追加など）なら順序は変わらない。配置が同じでも onAssign まで
  // 通すと呼び出し側で未保存フラグだけが立つため、ここで捌く。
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

/**
 * カードの長押しドラッグ。指の下の行のハイライト、端での自動スクロール、
 * 離したときの配置確定を受け持つ。
 */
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
  // ドラッグ中に指が乗っている行。ハイライト表示だけに使う。
  // undefined は「どの行にも乗っていない」、null は「未分類トレイの上」。
  const [hoverKey, setHoverKey] = useState<DropHit>(undefined);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  // ジェスチャ由来のコールバックはクロージャに古い state を掴み得るため、
  // ドラッグ中の workId は ref でも同期して持つ。
  // 2 指で別カードを同時に掴んだ場合の弾きに使う。
  const draggingIdRef = useRef<number | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportRef = useRef<ViewInstance>(null);
  // ドラッグ中の自動スクロール累積量。動いた分だけ掴んでいるカードを
  // 指に追従させるため、全カードへ渡してドラッグ中のものだけが加算する。
  const scrollCompensation = useSharedValue(0);
  // 補正を受けるカードの item id（-1 = ドラッグ中なし）。
  // 2 指で別カードを掴んだ場合、そのカードの isDragging も立つため、
  // 非アクティブ側に補正が乗らないようカード側で照合する。
  const dragOwnerId = useSharedValue(-1);

  const autoScroll = useEdgeAutoScroll({
    scrollRef,
    viewportRef,
    registry,
    scrollCompensation,
    onScrolled: (x, y) => {
      // 指を止めていても自動スクロールで指の下の行が変わるため、
      // ずらした矩形でヒットテストをやり直してハイライトを追従させる。
      const hit = registry.hitTest(x, y);
      setHoverKey((prev) => (prev === hit ? prev : hit));
    },
  });

  // ジェスチャ worklet から scheduleOnRN 経由で呼ばれるため参照を固定する。
  const handleDragMove = useCallback(
    (workId: number, x: number, y: number) => {
      // 開始を弾いたドラッグ（2 指目）からの更新は拾わない。
      if (workId !== draggingIdRef.current) return;
      autoScroll.onDragMove(x, y);
      const hit = registry.hitTest(x, y);
      // ハイライトは行が変わったときだけ更新する。毎フレーム setState すると
      // ドラッグ中に盤面全体が再レンダリングされてカクつく。
      setHoverKey((prev) => (prev === hit ? prev : hit));
    },
    [autoScroll, registry],
  );

  // ドラッグの終了・キャンセルに共通の後始末。
  const finishDrag = useCallback(() => {
    draggingIdRef.current = null;
    dragOwnerId.set(-1);
    setHoverKey(undefined);
    setDraggingId(null);
    autoScroll.onDragEnd();
    // 自動スクロール中は矩形をずらしているだけなので、実測値に戻して誤差を清算する。
    registry.remeasureAll();
  }, [autoScroll, dragOwnerId, registry]);

  // ジェスチャ worklet から scheduleOnRN 経由で呼ばれるため参照を固定する。
  const handleDragEnd = useCallback(
    (itemId: number, x: number, y: number) => {
      // 開始を弾いたドラッグからの終了通知は、進行中のドラッグ状態を
      // 壊さないよう無視する。
      if (itemId !== draggingIdRef.current) return;
      const hit = registry.hitTest(x, y);
      // 行内の挿入位置判定用に、指の下のカードも同じ座標で引いておく
      // （ドラッグ中のカード自身は指に追従して矩形がずれ得るため除外する）。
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
        assignment,
        boardItems,
      });
      if (drop.kind === "none") return;
      if (drop.haptic) haptics.impactLight();
      if (drop.anchor) {
        onAssign(itemId, drop.tierKey, drop.anchor.beforeItemId);
      } else {
        onAssign(itemId, drop.tierKey);
      }
    },
    [assignment, boardItems, finishDrag, onAssign, registry],
  );

  // ジェスチャが onEnd を通らずキャンセルされたときの後始末。
  // これを戻さないと draggingId が残り、重なり順とスクロール停止が戻らない。
  // キャンセルの原因が盤面のスクロール横取り等だと矩形がずれているため測り直す。
  const handleDragCancel = useCallback(
    // ジェスチャ worklet から scheduleOnRN 経由で呼ばれるため参照を固定する。
    (workId: number) => {
      if (workId !== draggingIdRef.current) return;
      finishDrag();
    },
    [finishDrag],
  );

  const handleDragStart = useCallback(
    // ジェスチャ worklet から scheduleOnRN 経由で呼ばれるため参照を固定する。
    (itemId: number) => {
      // 別カードのドラッグ中に発火した開始（2 指操作）は無視する。
      // 受け付けると補正量やタイマーがリセットされ、進行中のカードが跳ぶ。
      if (draggingIdRef.current !== null) return;
      draggingIdRef.current = itemId;
      dragOwnerId.set(itemId);
      setDraggingId(itemId);
      // スクロールしていると onLayout 時に測った矩形が実際の位置とズレる
      // （onLayout はスクロールでは発火しない）。掴んだ瞬間に測り直して、
      // ドロップ先の判定を今の画面状態に合わせる。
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

// 段名の編集シート・作品追加シート・カードメニューの開閉。
function useBoardSheets(labelsEditable: boolean) {
  // 名前編集中の tier。null のとき編集シートは閉じている。
  const [editingTier, setEditingTier] = useState<TierRow | null>(null);
  // 作品追加の検索シートが開いているか。
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  // タップで開くカードメニューの対象。null のときメニューは閉じている。
  const [menuItemId, setMenuItemId] = useState<number | null>(null);

  // 編集不可（共有処理中など）になったら開いているシートも閉じる。
  // 開きっぱなしにすると、確定しても捨てられる入力を残してしまう。
  // effect での同期 setState を避けるため、前回値との比較で
  // レンダー中に閉じる。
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

/**
 * tier 表の盤面。各 tier 行と未分類トレイがドロップ先になり、
 * 作品カードを長押しドラッグして行間を移動できる。
 *
 * 「どの行に落ちたか」の判定はここが持つ。カードは指の絶対座標を報告するだけで、
 * 行の矩形を知っているのは DropZone を並べたこのコンポーネントだからである。
 */
export function TierBoard({
  header,
  tiers,
  items,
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

  // 同じ id のアイテムが複数入ってきても盤面には 1 件だけ出す。
  // シーズン版・自由作成版は呼び出し側で既に mergeBoardItems 済みだが、
  // キャラクター版のように未マージの入力を渡す画面もあるため、
  // 表示の境界であるここでも潰す（issue #521）。
  // ジェスチャ worklet 経由で呼ばれる handleDragEnd の依存に使うため参照を固定する。
  const boardItems = useMemo(() => mergeBoardItems(items), [items]);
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

  // 支援技術からの移動用に、全 tier 行と未分類トレイを移動先として並べる。
  // memo したカードへ渡すため参照を固定する（変わると全カードが描き直される）。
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

  // カードのタップは全カードでメニューを開く。詳細への遷移はメニュー内の
  // 1 項目にするため、ここでは onItemPress を直接渡さない。
  const handleCardPress = useCallback(
    (item: TierItem) => {
      setMenuItemId(item.id);
    },
    [setMenuItemId],
  );

  // カードへ渡す props はカード間で共有する参照だけにする（カード単位の
  // クロージャを作らない）。理由は DraggableWorkCardProps の上のコメント参照。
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
      // 行内の挿入位置判定に使う矩形を登録するのは tier 行のカードだけ。
      // トレイのカードは順序を持たないため計測しない。
      registry={currentTierKey === null ? undefined : registry}
    />
  );

  const tray = unassignedItems(boardItems, assignment);
  const menuItem =
    menuItemId === null
      ? undefined
      : boardItems.find((item) => item.id === menuItemId);

  // ドラッグ中のカードを含む層（行・盤面・トレイ）を最前面に持ち上げる。
  // カード自身が付ける zIndex は同じ DropZone 内の兄弟にしか効かず、
  // 後に描画される下段の行や未分類トレイの下に潜ってしまう。
  // （Web では全 View が stacking context を持つため、カードの zIndex が
  // 祖先の外へは一切効かない）
  const draggingInTray =
    draggingId !== null && tray.some((item) => item.id === draggingId);
  const draggingInBoard = draggingId !== null && !draggingInTray;
  const canAddTier = labelsEditable && tiers.length < MAX_TIER_COUNT;

  return (
    // ScrollView の ref には measureInWindow が無いため、同じ大きさの View で
    // 包んでビューポート矩形を測る。ドラッグ中の端付近ではここが起点になる
    // 自動スクロールが走る（scrollEnabled は指操作だけを止めるので、
    // scrollTo によるプログラム的なスクロールは有効）。
    <View
      ref={viewportRef}
      style={styles.boardViewport}
      onLayout={autoScroll.measureViewport}
      collapsable={false}
    >
      <ScrollView
        ref={scrollRef}
        // ドラッグ中は指によるスクロールを止める。長押しで掴んだ後に盤面が
        // 自由に動くと、掴んだもの以外の意図しないスクロールでドロップ先を
        // 誤判定するため。自動スクロールはフック側で矩形を同期補正する。
        scrollEnabled={draggingId === null}
        onScroll={autoScroll.onScroll}
        onContentSizeChange={autoScroll.onContentSizeChange}
        // スクロールが止まった時点でも測り直しておく。ドラッグ開始時にも
        // 測り直すが、こちらを入れておくと掴んだ直後の 1 フレームでも
        // 矩形が正しく、ハイライトが最初から正確に出る。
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
            // 作品追加シートを開く操作を計測する（issue #214）。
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
            // 盤面に載っているアイテムは「追加済み」にして再追加させない。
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
      {/* シーズン候補に載らない作品を検索で追加する入口（issue #168）。
          編集ロック中（共有処理中など）は無効化する。
          onAddItem を持たないボード（キャラクター tier 表）では出さない。 */}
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
  // 編集対象は開いた時点の tier ではなく最新の tiers から引く。
  // シーズン切替などで tiers が差し替わっても、閉じるまで古い行を
  // 編集し続けて反映が消える事故を避けるため。見つからなければ閉じる。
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
  // 今いる行は移動先から外す。
  const currentTierKey = item ? (assignment.get(item.id) ?? null) : null;
  const destinations = allDestinations.filter(
    (destination) => destination.tierKey !== currentTierKey,
  );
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
        {/* 中身のタップがスクリムへ伝わって閉じないよう、カードも
            Pressable で受ける（TierLabelEditSheet と同じ構造）。 */}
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
                  onClose();
                  // シートの退場中に次のシートを出すと iOS で表示が
                  // 競合して開かないことがあるため、閉じ切る見込み時間だけ
                  // 遅らせる（ui/bottom-sheet の useDeferredOnClosed と同じ考え方）。
                  if (item) {
                    setTimeout(() => onItemPress(item), 500);
                  }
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
