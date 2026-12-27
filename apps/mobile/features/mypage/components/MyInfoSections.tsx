import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import type { SectionVisibility } from "../visibility";
import { BasicInfo } from "./BasicInfo";
import { ProfileInfoSections } from "./ProfileInfoSections";
import { ProfileSection } from "./ProfileSection";

/** 自分のページの基本情報・称号・視聴履歴・推し。他人のページと同じ部品に、公開範囲と編集ボタンを足す */
export function MyInfoSections({
  page,
  own,
  achievementsBody,
  first,
}: {
  page: PublicProfile;
  own: {
    basic: SectionVisibility;
    achievements: SectionVisibility;
    watchHistory: SectionVisibility;
    oshi: SectionVisibility;
  };
  achievementsBody?: ReactNode;
  first: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const hasBasicInfo =
    !!page.bio ||
    !!page.favoriteQuote ||
    page.genres.length > 0 ||
    (page.socialLinks?.length ?? 0) > 0;
  return (
    <>
      <ProfileSection
        title={t("基本情報")}
        access="visible"
        ownVisibility={own.basic}
        first={first}
        action={
          <Pressable
            onPress={() => router.push("/profile-edit")}
            accessibilityRole="button"
            accessibilityLabel={t("プロフィールを編集")}
            hitSlop={8}
            testID="mypage-edit-basic-button"
          >
            <Text className="text-body font-medium text-primary-text">
              {t("編集")}
            </Text>
          </Pressable>
        }
        testID="profile-section-basic"
      >
        {hasBasicInfo ? (
          <View className="items-center">
            <BasicInfo profile={page} />
          </View>
        ) : (
          <Text className="text-body text-muted">
            {t("自己紹介・好きなジャンル・SNS リンクを追加できます")}
          </Text>
        )}
      </ProfileSection>
      <ProfileInfoSections
        profile={page}
        own={own}
        achievementsBody={achievementsBody}
      />
    </>
  );
}
