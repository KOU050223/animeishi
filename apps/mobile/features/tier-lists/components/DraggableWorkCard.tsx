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
import { WorkImage } from "@mobile/components/anime-list/WorkImage";
import { useThemeColors } from "@mobile/lib/theme";
import type { TierItem } from "@mobile/features/tier-lists/types";
import { useCardTapProps } from "./cardTap";
import type { DropZoneRegistry } from "./dropZones";
import { useTierListStyles } from "./tierListStyles";

const DRAG_ACTIVATE_MS = 80;

export type TierMoveDestination = {
  tierKey: string | null;
  label: string;
};

export type DraggableWorkCardProps = {
  item: TierItem;
  currentTierKey: string | null;
  onDragStart: (itemId: number) => void;
  onDragMove: (itemId: number, x: number, y: number) => void;
  onDragEnd: (itemId: number, x: number, y: number) => void;
  onDragCancel: (itemId: number) => void;
  moveDestinations: TierMoveDestination[];
  onMove: (itemId: number, tierKey: string | null) => void;
  onPress?: ((item: TierItem) => void) | undefined;
  scrollCompensation?: SharedValue<number> | undefined;
  scrollCompensationOwner?: SharedValue<number> | undefined;
  registry?: DropZoneRegistry | undefined;
};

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
  const compensationFolded = useSharedValue(false);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .withTestId(`tier-card-gesture-${item.id}`)
        .activateAfterLongPress(DRAG_ACTIVATE_MS)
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
          scheduleOnRN(onDragEnd, item.id, e.absoluteX, e.absoluteY);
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
          if (isDragging.value) {
            isDragging.set(false);
            scheduleOnRN(onDragCancel, item.id);
          }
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

  const moveDestinations = allMoveDestinations.filter(
    (d) => d.tierKey !== currentTierKey,
  );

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

  const cardTapProps = useCardTapProps(onPress, item);

  const cardRef = useRef<ViewInstance>(null);
  const aliveRef = useRef(false);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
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
          {...cardTapProps}
        >
          <WorkImage
            uri={item.imageUrl}
            style={styles.cardImage}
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
