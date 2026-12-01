import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Text,
  View,
  type AccessibilityActionEvent,
  type ViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Ionicons from "@expo/vector-icons/Ionicons";
import { WorkImage } from "@/components/anime-list/WorkImage";
import { useThemeColors } from "@/lib/theme";
import type { TierItem } from "@/features/tier-lists/types";
import type { DropZoneRegistry } from "./dropZones";
import { useTierListStyles } from "./tierListStyles";

/** 長押しでドラッグを開始するまでの時間（ms）。 */
// これを 0 にすると、トレイや盤面の縦スクロールが全部ドラッグに吸われて
// 一覧をスクロールできなくなる。「長押ししてから掴む」で両立させる。
// 200ms は体感で「待たされる」ため、掴んだ感触を損なわない下限まで詰めている。
// これ以上短くすると、スクロールしようとした指がカードを掴んでしまう。
const DRAG_ACTIVATE_MS = 80;

/**
 * タップとみなす指離しの上限（ms・px）。これより短く小さい触れ方は
 * ドラッグ未発動のタップとして onPress を呼ぶ。
 */
const TAP_MAX_MS = 400;
const TAP_MAX_DISTANCE = 10;

/** ドラッグ以外での移動先。スイッチ操作などの支援技術から選ばせる。 */
export type TierMoveDestination = {
  /** 移動先の tier キー。null は未分類トレイへ戻す。 */
  tierKey: string | null;
  /** アクセシビリティアクションとして表示するラベル（例:「S に移動」）。 */
  label: string;
};

// コールバックがアイテムの id（や item）を引数に取るのは、親が全カードで同じ
// 関数を渡せるようにするため。カードごとに `() => f(item.id)` を作って渡すと
// 盤面の再レンダリング（ドラッグ中のハイライト切替）のたびに全カードの
// ジェスチャが作り直され、カード数百枚では 1 回数百 ms メインスレッドが止まる。
export type DraggableWorkCardProps = {
  item: TierItem;
  /** 今いる tier のキー（null は未分類トレイ）。移動先一覧から除くのに使う。 */
  currentTierKey: string | null;
  /** ドラッグ開始時。呼び出し側はこのアイテムを「移動中」として扱う。 */
  onDragStart: (itemId: number) => void;
  /** ドラッグ中の指の位置（ウィンドウ座標）。ドロップ先のハイライトに使う。 */
  onDragMove: (itemId: number, x: number, y: number) => void;
  /** 指を離したときの位置（ウィンドウ座標）。ここでドロップ先を確定する。 */
  onDragEnd: (itemId: number, x: number, y: number) => void;
  /**
   * onEnd を通らずにジェスチャが終わったとき（別ジェスチャに奪われた等の
   * キャンセル）。ドロップは確定せず、親側のドラッグ中フラグだけ戻す。
   */
  onDragCancel: (itemId: number) => void;
  /** 支援技術経由で提示する移動先一覧（現在位置はカード側で除く）。 */
  moveDestinations: TierMoveDestination[];
  /** アクセシビリティアクションで移動先が選ばれたとき。 */
  onMove: (itemId: number, tierKey: string | null) => void;
  onPress?: ((item: TierItem) => void) | undefined;
  /**
   * ドラッグ中に盤面が自動スクロールした累積量（px）。行が画面上を流れても
   * カードが指に追従するよう translateY に加算する。全カードで共有する値の
   * ため、ドラッグ中のカードでのみ効かせる（scrollCompensationOwner 参照）。
   */
  scrollCompensation?: SharedValue<number> | undefined;
  /**
   * 補正を受けるカードの item id。-1 は「補正中のドラッグなし」。
   * 盤面は同時に 1 枚のドラッグしか受け付けないが、2 指で掴まれたカードも
   * isDragging は立つため、これが無いと非アクティブ側にも補正が乗って
   * 掴んでいないカードが盤面上を流れてしまう。未指定なら従来通り
   * isDragging だけで判定する。
   */
  scrollCompensationOwner?: SharedValue<number> | undefined;
  /**
   * 渡すと自分の矩形をカード単位で登録し、ドロップ時の行内挿入位置
   * （どのカードの前後に落とすか）のヒットテストに使わせる（issue #218）。
   * 順序を持たない未分類トレイのカードには渡さない。
   */
  registry?: DropZoneRegistry | undefined;
};

/**
 * tier 表に並ぶアイテム 1 枚（作品・キャラクター共通。issue #169）。
 * 長押しでドラッグを開始し、離した位置で呼び出し側がドロップ先を判定する。
 *
 * 位置判定（どの行に落ちたか）はこのコンポーネントの責務ではない。
 * カードは「指の絶対座標」だけを報告し、行の矩形を知っている親が決める。
 */
export const DraggableWorkCard = memo(function DraggableWorkCard({
  item,
  currentTierKey,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  moveDestinations: allMoveDestinations,
  onMove,
  onPress,
  scrollCompensation,
  scrollCompensationOwner,
  registry,
}: DraggableWorkCardProps) {
  const styles = useTierListStyles();
  const colors = useThemeColors();
  const { t } = useTranslation();
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const isDragging = useSharedValue(false);
  // 終了時に scrollCompensation を translateY へ畳み込んだか。
  // onEnd と onFinalize は両方通るため、二重に足さないよう旗で弾く。
  const compensationFolded = useSharedValue(false);

  // GestureDetector へ渡すジェスチャは、ドラッグ途中で作り直されて
  // 中断されないよう参照を固定する（deps の props は親が安定させる前提）。
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .withTestId(`tier-card-gesture-${item.id}`)
        // スクロールとの競合を避けるため、長押ししてから初めてドラッグに入る。
        .activateAfterLongPress(DRAG_ACTIVATE_MS)
        // SharedValue の書き込みは .set() を使う（.value への代入は
        // React Compiler 系 lint の react/immutability に引っかかる）。
        .onStart(() => {
          compensationFolded.set(false);
          isDragging.set(true);
          scheduleOnRN(onDragStart, item.id);
        })
        .onUpdate((e) => {
          translateX.set(e.translationX);
          translateY.set(e.translationY);
          scheduleOnRN(onDragMove, item.id, e.absoluteX, e.absoluteY);
        })
        .onEnd((e) => {
          // 配置の確定は JS 側。カードは元位置へバネで戻し、
          // 実際の再配置は親が state を更新して再レンダリングする。
          scheduleOnRN(onDragEnd, item.id, e.absoluteX, e.absoluteY);
          // 自動スクロールの補正を translateY に畳み込んでから戻る。
          // 補正は isDragging が false になるとスタイルから外れるため、
          // 畳まないと戻り始めに補正分だけ跳んで見える。
          // 非アクティブな 2 指目（オーナーでないカード）には畳まない。
          if (
            scrollCompensation &&
            (scrollCompensationOwner === undefined ||
              scrollCompensationOwner.value === item.id)
          ) {
            translateY.set(translateY.value + scrollCompensation.value);
            compensationFolded.set(true);
          }
          translateX.set(withSpring(0));
          translateY.set(withSpring(0));
          isDragging.set(false);
        })
        .onFinalize(() => {
          // キャンセル（別ジェスチャに奪われた等）でもカードが浮いたままにならないよう戻す。
          // onEnd を通った終了では isDragging が既に false なので、
          // ここで true が残っている場合だけが「未確定のキャンセル」。
          // 親側のドラッグ中フラグ（スクロール停止・zIndex 制御）も戻す。
          if (isDragging.value) {
            isDragging.set(false);
            scheduleOnRN(onDragCancel, item.id);
          }
          // onEnd を通らなかったキャンセル経路でも同じく補正を畳み込む。
          if (
            scrollCompensation &&
            !compensationFolded.value &&
            (scrollCompensationOwner === undefined ||
              scrollCompensationOwner.value === item.id)
          ) {
            translateY.set(translateY.value + scrollCompensation.value);
            compensationFolded.set(true);
          }
          translateX.set(withSpring(0));
          translateY.set(withSpring(0));
        }),
    [
      compensationFolded,
      isDragging,
      onDragCancel,
      onDragEnd,
      onDragMove,
      onDragStart,
      scrollCompensation,
      scrollCompensationOwner,
      translateX,
      translateY,
      item.id,
    ],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      {
        translateY:
          translateY.value +
          (isDragging.value &&
          (scrollCompensationOwner === undefined ||
            scrollCompensationOwner.value === item.id)
            ? (scrollCompensation?.value ?? 0)
            : 0),
      },
      { scale: withSpring(isDragging.value ? 1.15 : 1) },
    ],
    zIndex: isDragging.value ? 100 : 0,
  }));

  // 今いる場所は移動先に出さない（選んでも何も起きないため）
  const moveDestinations = allMoveDestinations.filter(
    (d) => d.tierKey !== currentTierKey,
  );

  // ドラッグ&ドロップはスイッチ操作や VoiceOver では使えないため、
  // 移動先を選ぶだけのカスタムアクションを各カードに登録する。
  const accessibilityActions = [
    ...(onPress
      ? [
          {
            name: "activate",
            label: t("{{title}} のメニューを開く", { title: item.title }),
          },
        ]
      : []),
    ...moveDestinations.map((dest, i) => ({
      name: `move-${i}`,
      label: dest.label,
    })),
  ];

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "activate") {
      onPress?.(item);
      return;
    }
    const index = Number(event.nativeEvent.actionName.slice("move-".length));
    const dest = moveDestinations[index];
    if (dest) onMove(item.id, dest.tierKey);
  };

  // タップ判定は RN 自身のタッチイベントで行う。pan（RNGH）に乗せると
  // 長押し発動前の素早い指離しでコールバックが来ないことがあり、
  // Gesture.Race の Tap と併用しても発動しない環境がある（issue #886）。
  // こちらはジェスチャの成否に関わらず指の情報がそのまま届く受け身の
  // リスナーなので、ドラッグとは独立にタップだけを拾える。
  const touchStartRef = useRef<{ at: number; x: number; y: number } | null>(
    null,
  );

  // 行内の挿入位置判定用に自分の矩形をレジストリへ登録する。
  // 計測は DropZone と同じ仕組み（measureInWindow + ずらし世代で遅れ応答を
  // 弾く）。ドラッグ中の自分の矩形は transform 分ずれ得るため、ヒットテスト
  // 側ではドラッグ中カードを除外して使う前提。
  const cardRef = useRef<ViewInstance>(null);
  const aliveRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  // 再帰するため関数名式にしている（DropZone の measure と同じ経緯）。
  // registerCardMeasurer へ登録する effect の依存に使うため参照を固定する。
  const measureCard = useCallback(
    function measureCard() {
      if (!registry) return;
      const requestedEpoch = registry.epoch();
      cardRef.current?.measureInWindow((x, y, width, height) => {
        if (!aliveRef.current) return;
        if (registry.epoch() !== requestedEpoch) {
          measureCard();
          return;
        }
        registry.registerCard(item.id, { x, y, width, height });
      });
    },
    [registry, item.id],
  );
  useEffect(() => {
    if (!registry) return;
    return registry.registerCardMeasurer(item.id, measureCard);
  }, [registry, item.id, measureCard]);

  return (
    <GestureDetector gesture={pan}>
      {/* ボタンのロールや読み上げ名はジェスチャを付ける外側ではなく内側の View に
          持たせる。RNGH の Web 実装は role="button" の View では pointer capture を
          しないため、指（マウス）がカードの外に出た時点で pointerup を受け取れず、
          ドラッグが終わらないまま取り残されて盤面全体が操作不能になる。 */}
      <Animated.View
        ref={cardRef}
        onLayout={registry ? measureCard : undefined}
        style={[styles.card, animatedStyle]}
        testID={`tier-card-${item.id}`}
      >
        <View
          style={{ flex: 1 }}
          accessibilityLabel={
            onPress
              ? t("{{title}} のメニューを開く", { title: item.title })
              : t("{{title}}（長押しでドラッグ）", { title: item.title })
          }
          accessible={onPress ? true : undefined}
          accessibilityRole={onPress ? "button" : undefined}
          focusable={onPress ? true : undefined}
          onKeyDown={
            onPress
              ? (event) => {
                  if (
                    event.nativeEvent.key === "Enter" ||
                    event.nativeEvent.key === " "
                  ) {
                    event.preventDefault();
                    onPress(item);
                  }
                }
              : undefined
          }
          accessibilityActions={accessibilityActions}
          onAccessibilityAction={handleAccessibilityAction}
          onTouchStart={
            onPress
              ? (event) => {
                  const touch = event.nativeEvent;
                  touchStartRef.current = {
                    at: Date.now(),
                    x: touch.locationX,
                    y: touch.locationY,
                  };
                }
              : undefined
          }
          onTouchEnd={
            onPress
              ? (event) => {
                  const start = touchStartRef.current;
                  touchStartRef.current = null;
                  if (!start) return;
                  const touch = event.nativeEvent;
                  if (
                    Date.now() - start.at <= TAP_MAX_MS &&
                    Math.abs(touch.locationX - start.x) <= TAP_MAX_DISTANCE &&
                    Math.abs(touch.locationY - start.y) <= TAP_MAX_DISTANCE
                  ) {
                    onPress(item);
                  }
                }
              : undefined
          }
        >
          <WorkImage
            uri={item.imageUrl}
            style={styles.cardImage}
            // 画像が無い・読み込みに失敗したカード。同じ灰色のままだと
            // 読み込み中と区別が付かないため、「画像なし」と明記する（issue #606）。
            placeholder={
              <View style={styles.cardImageFallback}>
                <Ionicons
                  name="image-outline"
                  size={20}
                  color={colors.textMuted}
                />
                <Text style={styles.cardImageFallbackLabel}>
                  {t("画像なし")}
                </Text>
              </View>
            }
            loadingPlaceholder={
              <View style={styles.cardImageFallback}>
                <ActivityIndicator size="small" color={colors.textMuted} />
              </View>
            }
            accessibilityLabel={t("{{title}}のサムネイル", {
              title: item.title,
            })}
          />
          <View style={styles.cardLabel}>
            <Text style={styles.cardLabelText} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
});
