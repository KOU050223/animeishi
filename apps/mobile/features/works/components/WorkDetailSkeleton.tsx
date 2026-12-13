import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Skeleton, SkeletonGroup } from "@mobile/components/ui/Skeleton";

const DETAIL_ROW_WIDTHS = ["w-20", "w-14", "w-16"] as const;

const CREDIT_CHIP_WIDTHS = [
  { key: "a", width: "w-24" },
  { key: "b", width: "w-32" },
  { key: "c", width: "w-20" },
  { key: "d", width: "w-28" },
  { key: "e", width: "w-16" },
  { key: "f", width: "w-24" },
] as const;

export function WorkDetailSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup
      accessibilityLabel={t("作品を読み込んでいます")}
      className="gap-5"
      testID="work-detail-skeleton"
    >
      <View className="flex-row gap-4">
        <Skeleton className="h-[92px] w-[68px] rounded-md" />
        <View className="flex-1 justify-center gap-2 pr-6">
          <Skeleton className="h-5 w-4/5 rounded" />
          <Skeleton className="h-3.5 w-1/2 rounded" muted />
          <View className="mt-2 flex-row gap-1.5">
            <Skeleton className="h-6 w-20 rounded-full" muted />
            <Skeleton className="h-6 w-14 rounded-full" muted />
          </View>
        </View>
      </View>
      <WorkDetailInfoSkeletonBody />
    </SkeletonGroup>
  );
}

export function WorkDetailInfoSkeleton() {
  const { t } = useTranslation();
  return (
    <SkeletonGroup
      accessibilityLabel={t("読み込み中")}
      className="gap-3"
      testID="work-detail-info-skeleton"
    >
      <WorkDetailInfoSkeletonBody />
    </SkeletonGroup>
  );
}

function WorkDetailInfoSkeletonBody() {
  return (
    <View className="gap-3">
      <View className="gap-2">
        {DETAIL_ROW_WIDTHS.map((valueWidth) => (
          <View key={valueWidth} className="flex-row justify-between gap-4">
            <Skeleton className="h-3.5 w-16 rounded" />
            <Skeleton className={`h-3.5 rounded ${valueWidth}`} />
          </View>
        ))}
      </View>
      <View className="gap-2">
        <Skeleton className="h-4 w-32 rounded" />
        <View className="flex-row flex-wrap gap-1.5">
          {CREDIT_CHIP_WIDTHS.map(({ key, width }) => (
            <Skeleton key={key} className={`h-6 rounded-full ${width}`} />
          ))}
        </View>
      </View>
      <View className="flex-row gap-4">
        <Skeleton className="h-4 w-20 rounded" />
        <Skeleton className="h-4 w-24 rounded" />
      </View>
    </View>
  );
}
