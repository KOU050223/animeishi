import type { ReactNode } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useThemeColors } from "@mobile/lib/theme";
import {
  visibilityLabel,
  type SectionAccess,
  type SectionVisibility,
} from "../visibility";

/**
 * マイページの 1 セクション。自分のページと他人のページで同じものを使う。
 * friends_only は未交換の人に見出しと「交換すると見られます」だけを出し、hidden は何も出さない。
 */
export function ProfileSection({
  title,
  access,
  ownVisibility,
  action,
  first = false,
  testID,
  children,
}: {
  title: string;
  access: SectionAccess;
  /** 本人が見ているときだけ渡す。見出しの横に公開範囲を出す */
  ownVisibility?: SectionVisibility | undefined;
  action?: ReactNode;
  /** 画面の先頭に置くときは上の余白を取らない */
  first?: boolean;
  testID: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (access === "hidden") return null;

  return (
    <View className={first ? "w-full" : "mt-7 w-full"} testID={testID}>
      <View className="flex-row items-center gap-2">
        <Text className="text-title font-bold text-foreground">{title}</Text>
        {ownVisibility ? (
          <View
            className="flex-row items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5"
            testID={`${testID}-visibility`}
          >
            <Ionicons
              name={
                ownVisibility === "public"
                  ? "globe-outline"
                  : ownVisibility === "friends"
                    ? "people"
                    : "lock-closed"
              }
              size={11}
              color={colors.textMuted}
            />
            <Text className="text-caption text-muted">
              {visibilityLabel(t, ownVisibility)}
            </Text>
          </View>
        ) : null}
        <View className="flex-1" />
        {access === "visible" ? action : null}
      </View>
      {access === "friends_only" ? (
        <View
          className="mt-3 flex-row items-center gap-2 rounded-sheet border border-dashed border-border px-4 py-4"
          testID={`${testID}-locked`}
        >
          <Ionicons
            name="lock-closed-outline"
            size={16}
            color={colors.textMuted}
          />
          <Text className="text-body text-muted">
            {t("交換すると見られます")}
          </Text>
        </View>
      ) : (
        <View className="mt-3">{children}</View>
      )}
    </View>
  );
}
