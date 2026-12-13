import { forwardRef, useEffect, useRef } from "react";
import { StyleSheet, Text, View, type ViewInstance } from "react-native";
import { WorkImage } from "@mobile/components/anime-list/WorkImage";
import { useThemeColors, type ThemeColors } from "@mobile/lib/theme";
import {
  tierLabelFontSize,
  tierLabelTextColor,
} from "@mobile/features/tier-lists/label";
import type { TierRow } from "@mobile/features/tier-lists/types";

export type SnapshotItem = {
  id: number;
  tierKey: string;
  title: string;
  imageUrl?: string | null;
};

export type TierBoardSnapshotProps = {
  title: string;
  tiers: TierRow[];
  items: SnapshotItem[];
  onReady?: () => void;
};

const SNAPSHOT_WIDTH = 640;
const CARD_SIZE = 64;

export const TierBoardSnapshot = forwardRef<
  ViewInstance,
  TierBoardSnapshotProps
>(function TierBoardSnapshot({ title, tiers, items, onReady }, ref) {
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const imageCount = (() => {
    const tierKeys = new Set(tiers.map((t) => t.key));
    return items.filter((item) => tierKeys.has(item.tierKey) && !!item.imageUrl)
      .length;
  })();
  const settledRef = useRef(0);
  const firedRef = useRef(false);

  const markImageSettled = () => {
    settledRef.current += 1;
    if (!firedRef.current && settledRef.current >= imageCount) {
      firedRef.current = true;
      onReady?.();
    }
  };

  useEffect(() => {
    if (imageCount === 0 && !firedRef.current) {
      firedRef.current = true;
      onReady?.();
    }
  }, [imageCount, onReady]);

  return (
    // Android で view-shot が失敗しないよう collapsable={false} は必須
    <View ref={ref} collapsable={false} style={styles.root}>
      <Text style={styles.title}>{title}</Text>
      {tiers.map((tier) => {
        const rowItems = items.filter((item) => item.tierKey === tier.key);
        return (
          <View key={tier.key} style={styles.row}>
            <View style={[styles.labelCell, { backgroundColor: tier.color }]}>
              <Text
                style={[
                  styles.labelText,
                  {
                    fontSize: tierLabelFontSize(tier.label, 16),
                    color: tierLabelTextColor(tier.color),
                  },
                ]}
                numberOfLines={3}
              >
                {tier.label}
              </Text>
            </View>
            <View style={styles.works}>
              {rowItems.map((item) => (
                <View key={item.id} style={styles.card}>
                  <WorkImage
                    uri={item.imageUrl}
                    style={styles.cardImage}
                    placeholder=<View style={styles.cardImageFallback} />
                    transition={0}
                    onFirstLoadSettled={markImageSettled}
                  />
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
});

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    root: {
      width: SNAPSHOT_WIDTH,
      backgroundColor: colors.background,
      padding: 16,
      gap: 4,
    },
    title: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: 8,
    },
    row: { flexDirection: "row", minHeight: CARD_SIZE + 16 },
    labelCell: {
      width: 64,
      alignItems: "center",
      justifyContent: "center",
      padding: 4,
    },
    labelText: {
      fontWeight: "700",
      fontSize: 16,
      textAlign: "center",
    },
    works: {
      flex: 1,
      backgroundColor: colors.tierDropArea,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      padding: 6,
      gap: 6,
    },
    card: { width: CARD_SIZE },
    cardImage: {
      width: CARD_SIZE,
      height: CARD_SIZE,
      borderRadius: 4,
    },
    cardImageFallback: {
      width: CARD_SIZE,
      height: CARD_SIZE,
      borderRadius: 4,
      backgroundColor: colors.tierCardFallback,
    },
    cardTitle: {
      color: colors.text,
      fontSize: 9,
      lineHeight: 11,
      textAlign: "center",
      marginTop: 2,
    },
  });
}
