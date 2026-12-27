import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import { SocialLinksList } from "@mobile/features/social-links/components/SocialLinksList";

/** 自己紹介・好きなセリフ・ジャンル・SNS リンク */
export function BasicInfo({
  profile,
}: {
  profile: Pick<
    PublicProfile,
    "bio" | "favoriteQuote" | "genres" | "socialLinks"
  >;
}) {
  const { t } = useTranslation();
  return (
    <>
      {profile.bio ? (
        <Text className="text-secondary text-center mt-2">{profile.bio}</Text>
      ) : null}

      {profile.favoriteQuote ? (
        <View className="mt-4 border-l-4 border-purple-400 pl-3 self-start">
          <Text className="text-muted italic">{profile.favoriteQuote}</Text>
        </View>
      ) : null}

      {profile.genres.length > 0 ? (
        <View className="mt-6 self-start w-full">
          <Text className="text-sm font-semibold text-secondary mb-2">
            {t("好きなジャンル")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {profile.genres.map((g) => (
              <View
                key={g}
                className="bg-purple-100 dark:bg-purple-900 rounded-full px-3 py-1"
              >
                <Text className="text-purple-700 dark:text-purple-300 text-sm">
                  {g}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <SocialLinksList links={profile.socialLinks ?? []} />
    </>
  );
}
