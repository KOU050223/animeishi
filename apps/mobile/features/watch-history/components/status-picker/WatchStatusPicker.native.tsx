import {
  ScrollView,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { BottomSheet } from "@mobile/components/ui/bottom-sheet";
import { Text } from "@mobile/components/ui/Text";
import { WorkImage } from "@mobile/components/anime-list/WorkImage";
import {
  getPosterInitial,
  getPosterPalette,
} from "@mobile/components/anime-list/animeListUtils";
import type { WatchStatusPickerProps } from "./types";
import { WatchStatusRows } from "./WatchStatusRows";

function SmallPoster({
  uri,
  title,
}: {
  uri: string | null | undefined;
  title: string;
}) {
  const colorScheme = useColorScheme();
  const palette = getPosterPalette(
    title,
    colorScheme === "dark" ? "dark" : "light",
  );
  const shape = {
    width: 40,
    height: 54,
    borderRadius: 6,
  } as const;
  const placeholder = (
    <View
      style={[
        shape,
        {
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderWidth: 1,
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <Text variant="headline" style={{ color: palette.text }}>
        {getPosterInitial(title)}
      </Text>
    </View>
  );
  return (
    <WorkImage
      uri={uri}
      style={[shape, { backgroundColor: palette.bg }]}
      placeholder={placeholder}
    />
  );
}

export function WatchStatusPicker({
  visible,
  work,
  currentState,
  onClose,
  onClosed,
  onSelect,
  onClear,
  onOpenDetails,
  testID,
}: WatchStatusPickerProps) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      {...(onClosed !== undefined ? { onClosed } : {})}
      scrimAccessibilityLabel={t("視聴ステータスの選択を閉じる")}
      closeButtonAccessibilityLabel={t("視聴ステータスの選択を閉じる")}
      {...(testID !== undefined ? { testID } : {})}
    >
      <ScrollView
        style={{ maxHeight: height * 0.7 }}
        contentContainerClassName="px-5 pt-4 pb-8"
      >
        <View className="flex-row items-center gap-3">
          <SmallPoster uri={work.hostedImageUrl} title={work.title} />
          <Text variant="headline" className="flex-1" numberOfLines={2}>
            {work.title}
          </Text>
        </View>
        <Text variant="subhead" tone="muted" className="mb-2 mt-5">
          {t("視聴ステータスを変更")}
        </Text>
        <WatchStatusRows
          currentState={currentState}
          rowHeight={52}
          compact={false}
          showDetails
          {...(testID !== undefined ? { testID } : {})}
          onSelect={onSelect}
          onClear={onClear}
          onOpenDetails={onOpenDetails}
        />
      </ScrollView>
    </BottomSheet>
  );
}
