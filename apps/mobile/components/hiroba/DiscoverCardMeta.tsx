import { Image, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Text } from "@mobile/components/ui";
import { CardPressableAction } from "@mobile/components/ui/card-pressable";
import { useThemeColors } from "@mobile/lib/theme";

export function DiscoverCardMeta({
  title,
  subtitle,
  ownerUsername,
  ownerProfileImageUrl,
  likeCount,
  likedByMe,
  isOwn,
  likePending,
  likeAccessibilityLabel,
  likeTestID,
  onPressLike,
  reportAccessibilityLabel,
  reportTestID,
  onPressReport,
}: {
  title: string;
  subtitle: string;
  ownerUsername: string;
  ownerProfileImageUrl: string | null;
  likeCount: number;
  likedByMe: boolean;
  isOwn: boolean;
  likePending: boolean;
  likeAccessibilityLabel: string;
  likeTestID: string;
  onPressLike: () => void;
  reportAccessibilityLabel: string;
  reportTestID: string;
  onPressReport: () => void;
}) {
  const colors = useThemeColors();
  const initial = ownerUsername.slice(0, 1);

  return (
    <View className="flex-row items-center gap-2.5">
      {ownerProfileImageUrl ? (
        <Image
          source={{ uri: ownerProfileImageUrl }}
          className="h-7 w-7 rounded-full bg-surface-muted"
        />
      ) : (
        <View className="h-7 w-7 items-center justify-center rounded-full bg-primary-soft">
          <Text variant="caption" tone="primary" className="font-bold">
            {initial}
          </Text>
        </View>
      )}
      <View className="flex-1">
        <Text variant="subtitle" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="subhead" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View className="flex-row items-center gap-1.5">
        <CardPressableAction>
          <TouchableOpacity
            className="flex-row items-center gap-1 rounded-md px-1.5 py-1"
            onPress={onPressLike}
            disabled={isOwn || likePending}
            accessibilityRole="button"
            accessibilityLabel={likeAccessibilityLabel}
            accessibilityState={{ disabled: isOwn || likePending }}
            testID={likeTestID}
          >
            <Ionicons
              name={likedByMe ? "heart" : "heart-outline"}
              size={16}
              color={
                isOwn
                  ? colors.border
                  : likedByMe
                    ? colors.danger
                    : colors.textMuted
              }
            />
            <Text variant="subhead" tone={likedByMe ? "danger" : "muted"}>
              {likeCount}
            </Text>
          </TouchableOpacity>
        </CardPressableAction>
        {!isOwn ? (
          <CardPressableAction>
            <TouchableOpacity
              className="rounded-md p-1"
              onPress={onPressReport}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={reportAccessibilityLabel}
              testID={reportTestID}
            >
              <Ionicons
                name="flag-outline"
                size={15}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </CardPressableAction>
        ) : null}
      </View>
    </View>
  );
}
