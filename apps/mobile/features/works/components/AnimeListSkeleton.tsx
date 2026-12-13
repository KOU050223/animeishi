import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";
import { useAnimeListStyles } from "./animeListStyles";

const SKELETON_MIN_COUNT = 6;

export function AnimeListSkeleton({
  cardWidth,
  contentWidth,
  numColumns,
}: {
  cardWidth: number;
  contentWidth: number;
  numColumns: number;
}) {
  const { t } = useTranslation();
  const styles = useAnimeListStyles();
  const count = Math.max(numColumns * 3, SKELETON_MIN_COUNT);
  return (
    <SkeletonGroup
      style={[styles.skeletonContainer, { width: contentWidth }]}
      accessibilityLabel={t("作品を読み込んでいます")}
      testID="anime-list-skeleton"
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={[styles.card, { width: cardWidth }]}
          testID="anime-list-skeleton-card"
        >
          <Skeleton style={styles.skeletonPoster} />
          <View style={styles.skeletonBody}>
            <Skeleton style={styles.skeletonLine} />
            <Skeleton
              style={[styles.skeletonLine, styles.skeletonLineShort]}
              muted
            />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}
