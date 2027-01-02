import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { HANDLE_MAX_LENGTH } from "@animeishi/shared";
import { BackButton, Button, Input } from "@mobile/components/ui";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { ApiRequestError } from "@mobile/lib/apiError";
import { haptics } from "@mobile/lib/haptics";
import { useThemeColors } from "@mobile/lib/theme";
import { PublicSettingsSection } from "@mobile/features/me/components/PublicSettingsSection";
import type { PublicSettingItem } from "@mobile/features/me/components/PublicSettingsSection";
import { useProfile, useUpdateProfile } from "@mobile/features/me/useProfile";
import { useProfileAvatarUpload } from "@mobile/features/me/useProfileAvatar";
import { useUpdateSectionVisibility } from "@mobile/features/mypage/useSectionVisibility";
import {
  SECTION_VISIBILITIES,
  VISIBILITY_FIELD,
  type SectionVisibility,
} from "@mobile/features/mypage/visibility";
import { useSocialLinks } from "@mobile/features/social-links/socialLinks";

type Profile = NonNullable<ReturnType<typeof useProfile>["data"]>;
type ToastMessage = { type: "success" | "error"; message: string };
type ShowToast = (next: ToastMessage) => void;

function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast: ShowToast = (next) => {
    setToast(next);
    AccessibilityInfo.announceForAccessibility(next.message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };
  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);
  return { toast, showToast };
}

function useProfileDraft(profile: Profile | undefined) {
  const [username, setUsername] = useState("");
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState("");
  const [favoriteQuote, setFavoriteQuote] = useState("");
  const initialized = useRef(false);
  useEffect(() => {
    if (!profile || initialized.current) return;
    setUsername(profile.username ?? "");
    setHandle(profile.handle ?? "");
    setBio(profile.bio ?? "");
    setFavoriteQuote(profile.favoriteQuote ?? "");
    initialized.current = true;
  }, [profile]);
  return {
    username,
    setUsername,
    handle,
    setHandle,
    bio,
    setBio,
    favoriteQuote,
    setFavoriteQuote,
  };
}

type ProfileDraft = ReturnType<typeof useProfileDraft>;

export function EditProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const profile = useProfile();
  const { refetch: refetchProfile } = profile;
  const draft = useProfileDraft(profile.data);
  const { toast, showToast } = useToast();

  useFocusEffect(
    useCallback(() => {
      void refetchProfile();
    }, [refetchProfile]),
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/(tabs)/card");
  };

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={["bottom"]}
      testID="edit-profile-screen"
    >
      <Stack.Screen
        options={{
          title: t("プロフィールを編集"),
          headerBackVisible: false,
          headerLeft: () => (
            <BackButton
              onPress={handleBack}
              accessibilityLabel={t("戻る")}
              testID="edit-profile-back-button"
            />
          ),
        }}
      />
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {profile.isLoading ? (
          <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
        ) : !profile.data ? (
          <View className="flex-1 items-center justify-center px-6">
            <Text className="mb-4 text-center text-base text-danger">
              {t("プロフィールの取得に失敗しました")}
            </Text>
            <TouchableOpacity
              className="rounded-control bg-primary px-6 py-3"
              onPress={() => void profile.refetch()}
              accessibilityRole="button"
              accessibilityLabel={t("プロフィールを再取得")}
              testID="edit-profile-retry-button"
            >
              <Text className="font-semibold text-on-primary">
                {t("再試行")}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerClassName="pb-10 pt-4"
          >
            <View className="w-full max-w-2xl self-center">
              <View className="px-4">
                <AvatarChangeButton showToast={showToast} />
              </View>
              <ProfileEditForm draft={draft} showToast={showToast} />
              <ProfilePublicSettings
                profile={profile.data}
                showToast={showToast}
              />
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <ProfileToast toast={toast} />
    </SafeAreaView>
  );
}

function AvatarChangeButton({ showToast }: { showToast: ShowToast }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const uploadAvatar = useProfileAvatarUpload();

  function onChangeAvatar() {
    uploadAvatar.mutate(undefined, {
      onSuccess: (data) => {
        if (!data) return;
        haptics.success();
        showToast({ type: "success", message: t("画像を更新しました") });
      },
      onError: () =>
        showToast({
          type: "error",
          message: t("画像のアップロードに失敗しました"),
        }),
    });
  }

  return (
    <TouchableOpacity
      className="items-center rounded-control border border-dashed border-border-strong bg-surface py-4"
      onPress={onChangeAvatar}
      disabled={uploadAvatar.isPending}
      accessibilityRole="button"
      accessibilityLabel={t("プロフィール画像を変更")}
      testID="profile-avatar-change-button"
    >
      {uploadAvatar.isPending ? (
        <ActivityIndicator color={colors.primaryText} />
      ) : (
        <Text className="font-semibold text-primary-text">
          {t("プロフィール画像を変更")}
        </Text>
      )}
    </TouchableOpacity>
  );
}

function ProfileEditForm({
  draft,
  showToast,
}: {
  draft: ProfileDraft;
  showToast: ShowToast;
}) {
  const { t } = useTranslation();
  const updateProfile = useUpdateProfile();

  function onSave() {
    updateProfile.mutate(
      {
        username: draft.username.trim(),
        handle: draft.handle.trim().toLowerCase(),
        bio: draft.bio.trim() || undefined,
        favoriteQuote: draft.favoriteQuote.trim() || undefined,
      },
      {
        onSuccess: () => {
          haptics.success();
          showToast({
            type: "success",
            message: t("プロフィールを保存しました"),
          });
        },
        onError: (error) =>
          showToast({
            type: "error",
            message:
              error instanceof ApiRequestError
                ? t(error.message, { defaultValue: error.message })
                : t("保存に失敗しました"),
          }),
      },
    );
  }

  return (
    <View className="mt-6 gap-4 px-4">
      <View>
        <Text className="mb-1 text-sm font-medium text-secondary">
          {t("ユーザー名")}
        </Text>
        <Input
          value={draft.username}
          onChangeText={draft.setUsername}
          placeholder={t("ユーザー名")}
          maxLength={20}
          accessibilityLabel={t("ユーザー名入力")}
          testID="profile-username-input"
        />
      </View>

      <View>
        <Text className="mb-1 text-sm font-medium text-secondary">
          {t("ハンドル")}
        </Text>
        <Input
          value={draft.handle}
          onChangeText={(value) => draft.setHandle(value.toLowerCase())}
          placeholder="uomi"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={HANDLE_MAX_LENGTH}
          accessibilityLabel={t("ハンドル入力")}
          testID="profile-handle-input"
        />
        <Text className="mt-1 text-xs text-muted">
          {t("公開プロフィールの短い URL に使われます")}
        </Text>
      </View>

      <View>
        <Text className="mb-1 text-sm font-medium text-secondary">
          {t("自己紹介")}
        </Text>
        <Input
          value={draft.bio}
          onChangeText={draft.setBio}
          placeholder={t("自己紹介")}
          multiline
          numberOfLines={3}
          maxLength={500}
          accessibilityLabel={t("自己紹介入力")}
          testID="profile-bio-input"
        />
      </View>

      <View>
        <Text className="mb-1 text-sm font-medium text-secondary">
          {t("好きなセリフ")}
        </Text>
        <Input
          value={draft.favoriteQuote}
          onChangeText={draft.setFavoriteQuote}
          placeholder={t("好きなセリフ")}
          maxLength={500}
          accessibilityLabel={t("好きなセリフ入力")}
          testID="profile-favorite-quote-input"
        />
      </View>

      <View className="mt-2">
        <Button
          label={t("保存")}
          onPress={onSave}
          loading={updateProfile.isPending}
          accessibilityLabel={t("プロフィールを保存")}
          testID="profile-save-button"
        />
      </View>
    </View>
  );
}

function ProfilePublicSettings({
  profile,
  showToast,
}: {
  profile: Profile;
  showToast: ShowToast;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const updateVisibility = useUpdateSectionVisibility();
  const { data: socialLinks } = useSocialLinks();
  const countLinks = (visibility: SectionVisibility) =>
    socialLinks?.items.filter((item) => item.visibility === visibility)
      .length ?? 0;

  const items: PublicSettingItem[] = [
    {
      key: "basic",
      label: t("基本情報"),
      description: t(
        "名前・アイコン・自己紹介・好きなジャンル。全体公開にすると、ひろばの「みつける」に載り、共有リンクから誰でも見られます。交換した相手には必ず見えます",
      ),
      choices: ["public", "friends"],
      value: profile.basicVisibility,
    },
    {
      key: "meishi",
      label: t("名刺"),
      description: t("名刺の画像。共有リンクから開いた人にも見えます"),
      choices: SECTION_VISIBILITIES,
      value: profile.meishiVisibility,
    },
    {
      key: "achievements",
      label: t("実績"),
      description: t("獲得した実績"),
      choices: SECTION_VISIBILITIES,
      value: profile.achievementsVisibility,
    },
    {
      key: "watchHistory",
      label: t("視聴履歴"),
      description: t(
        "いま見ている作品と視聴数。非公開にすると、フレンドの近況に視聴の記録が流れず、共通点も出なくなります",
      ),
      choices: SECTION_VISIBILITIES,
      value: profile.watchHistoryVisibility,
    },
    {
      key: "oshi",
      label: t("推し・ティア表"),
      description: t(
        "推しの作品・ティア表・作品リスト。ティア表や作品リストごとの公開設定と厳しいほうが使われます",
      ),
      choices: SECTION_VISIBILITIES,
      value: profile.oshiVisibility,
    },
    {
      key: "social-links",
      label: t("SNS リンク"),
      description: t(
        "全体公開 {{public}}・交換した相手だけ {{friends}}・非公開 {{private}}",
        {
          public: countLinks("public"),
          friends: countLinks("friends"),
          private: countLinks("private"),
        },
      ),
      onPress: () => router.push("/social-links"),
    },
  ];

  return (
    <PublicSettingsSection
      items={items}
      disabled={updateVisibility.isPending}
      onChange={(key, visibility) => {
        const field = VISIBILITY_FIELD[key as keyof typeof VISIBILITY_FIELD];
        updateVisibility.mutate(
          { [field]: visibility },
          {
            onSuccess: () =>
              showToast({
                type: "success",
                message: t("公開設定を更新しました"),
              }),
            onError: () =>
              showToast({
                type: "error",
                message: t("公開設定の更新に失敗しました"),
              }),
          },
        );
      }}
    />
  );
}

function ProfileToast({ toast }: { toast: ToastMessage | null }) {
  const success = toast?.type === "success";
  return (
    <View
      testID="profile-toast-layer"
      pointerEvents="box-none"
      style={styles.toastLayer}
    >
      {toast ? (
        <View
          className={`mx-4 mt-2 rounded-lg px-4 py-3 shadow-md ${
            success ? "bg-success-soft" : "bg-danger-soft"
          }`}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          <Text
            className={
              success
                ? "text-sm font-medium text-success"
                : "text-sm font-medium text-danger"
            }
          >
            {toast.message}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toastLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
});
