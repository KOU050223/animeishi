import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ScrollViewInstance,
} from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { HANDLE_MAX_LENGTH } from "@animeishi/shared";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Input } from "@mobile/components/ui";
import { ListLoadingSkeleton } from "@mobile/components/ui/ListLoadingSkeleton";
import { Button } from "@mobile/components/ui/Button";
import { GroupedList } from "@mobile/components/ui/grouped-list";
import { ProfileMeishiPreview } from "@mobile/features/me/components/ProfileMeishiPreview";
import { ProfileMeishiHint } from "@mobile/features/me/components/ProfileMeishiHint";
import { AnnictConnectionCard } from "@mobile/features/annict/components/AnnictConnectionCard";
import { AnnictConnectionStatusRow } from "@mobile/features/me/components/AnnictConnectionStatusRow";
import { DeleteAccountSection } from "@mobile/features/me/components/DeleteAccountSection";
import { MalAttribution } from "@mobile/components/profile/MalAttribution";
import { PasskeySection } from "@mobile/features/me/components/PasskeySection";
import { AppVersionFooter } from "@mobile/features/me/components/AppVersionFooter";
import { useProfile, useUpdateProfile } from "@mobile/features/me/useProfile";
import { useSignOut } from "@mobile/features/auth/useSignOut";
import { ApiRequestError } from "@mobile/lib/apiError";
import { useProfileAvatarUpload } from "@mobile/features/me/useProfileAvatar";
import { useMeishiLibrary } from "@mobile/features/meishi/useMeishiLibrary";
import { buildProfileUrl } from "@mobile/lib/profileUrl";
import { featureFlags } from "@mobile/lib/featureFlags";
import { useDanimeImportEnabled } from "@mobile/lib/featureFlags/useDanimeImportEnabled";
import { useDanimeEpisodeJob } from "@mobile/features/import/useDanimeImport";
import { episodeJobStatusText } from "@mobile/features/import/episodeJobStatus";
import { haptics } from "@mobile/lib/haptics";
import { useThemeColors } from "@mobile/lib/theme";
import { pushNotifications } from "@mobile/lib/pushNotifications";
import { NowWatchingBubble } from "@mobile/features/user/components/NowWatchingBubble";
import { AnimeWorkDetailSheet } from "@mobile/features/works/components";
import type { WorkDetailSheetTarget } from "@mobile/features/works/components";
import {
  useFavoriteIds,
  useToggleFavorite,
} from "@mobile/features/favorites/useFavorites";
import { alert } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { resolveMeishiDocument } from "@mobile/features/meishi/templates";
import type {
  ImageElement,
  MeishiDocument,
} from "@mobile/features/meishi/types";
import { PublicSettingsSection } from "@mobile/features/me/components/PublicSettingsSection";
import type { PublicSettingItem } from "@mobile/features/me/components/PublicSettingsSection";
import { usePublicSettings } from "@mobile/features/me/usePublicSettings";
import { useSocialLinks } from "@mobile/features/social-links/socialLinks";

type Profile = NonNullable<ReturnType<typeof useProfile>["data"]>;
type Toast = { type: "success" | "error"; message: string };
type ShowToast = (next: Toast) => void;

function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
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

export function ProfileScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // iOS のネイティブヘッダーは large title 指定で透過になり、ScrollView が
  // ヘッダーの下に潜り込む。scroll inset の自動調整はトップの ScrollView に
  // 効かないケースがあるため、library / social と同じくヘッダー高さ分だけ
  // 全体を下げる（large title が畳まれると値も変わる）。Android/Web は
  // ヘッダーが不透明でコンテンツがバー下から始まるため、同じ余白を取ると
  // ヘッダー下に空白ができてしまう（issue #395 Phase 2、#491）。
  const headerHeight = useHeaderHeight();
  const contentTopPadding = Platform.OS === "ios" ? headerHeight : 0;
  const { data: profile, isLoading, isError, refetch } = useProfile();
  const { defaultCard: meishiDefaultCard, reload: reloadMeishi } =
    useMeishiLibrary();
  const draft = useProfileDraft(profile);
  const { toast, showToast } = useToast();
  const [selectedWork, setSelectedWork] =
    useState<WorkDetailSheetTarget | null>(null);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const annictCardY = useRef(0);
  const scrollToAnnictCard = () => {
    scrollRef.current?.scrollTo({
      y: Math.max(annictCardY.current - 12, 0),
      animated: true,
    });
  };

  // useFocusEffect はコールバックの参照変化で購読し直すため、useCallback を残す。
  useFocusEffect(
    useCallback(() => {
      void reloadMeishi();
      void refetch();
    }, [reloadMeishi, refetch]),
  );

  const loadFailed = isError && !profile;

  return (
    <View
      className="flex-1 bg-background-muted"
      style={{ paddingTop: contentTopPadding }}
      testID="profile-screen"
    >
      <ScrollView
        ref={scrollRef}
        className="flex-1"
        // 下端はネイティブのタブバーに潜り込むため、最後の要素がその下に
        // 隠れないようタブバー分の inset を余白へ足す（issue #462）。
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={
          isLoading || loadFailed
            ? styles.loadingContent
            : // react-doctor-disable-next-line react-doctor/rn-scrollview-dynamic-padding -- safe area の inset は表示中に変わらない
              { paddingBottom: 48 + insets.bottom }
        }
      >
        {isLoading ? (
          <ListLoadingSkeleton accessibilityLabel={t("読み込み中")} />
        ) : loadFailed ? (
          <ProfileLoadError onRetry={() => void refetch()} />
        ) : (
          <ProfileContent
            profile={profile}
            meishiDoc={meishiDefaultCard?.document ?? null}
            draft={draft}
            showToast={showToast}
            onShowAnnictDetails={scrollToAnnictCard}
            onAnnictCardLayout={(y) => {
              annictCardY.current = y;
            }}
            onOpenWork={setSelectedWork}
          />
        )}
      </ScrollView>

      <ProfileToast toast={toast} top={contentTopPadding} />

      <ProfileWorkDetailSheet
        work={selectedWork}
        onClose={() => setSelectedWork(null)}
      />
    </View>
  );
}

function ProfileLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Text className="mb-4 text-center text-danger">
        {t("プロフィールの取得に失敗しました")}
      </Text>
      <TouchableOpacity
        className="rounded-lg bg-primary px-6 py-3"
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t("プロフィールを再取得")}
      >
        <Text className="font-semibold text-white">{t("再試行")}</Text>
      </TouchableOpacity>
      <View className="mt-6 self-stretch">
        <AnnictConnectionCard surface="profile_card" />
      </View>
    </>
  );
}

function ProfileContent({
  profile,
  meishiDoc,
  draft,
  showToast,
  onShowAnnictDetails,
  onAnnictCardLayout,
  onOpenWork,
}: {
  profile: Profile | undefined;
  meishiDoc: MeishiDocument | null;
  draft: ProfileDraft;
  showToast: ShowToast;
  onShowAnnictDetails: () => void;
  onAnnictCardLayout: (y: number) => void;
  onOpenWork: (work: WorkDetailSheetTarget) => void;
}) {
  const { t } = useTranslation();
  const signOut = useSignOut();
  return (
    <>
      <View className="mb-4 px-4 pt-2">
        <AnnictConnectionStatusRow
          connectedLabel="Annict と連携済み"
          unconnectedLabel="Annict と連携していません"
          connectLabel="連携する"
          surface="profile_header"
          onShowDetails={onShowAnnictDetails}
        />
      </View>

      <MeishiPreviewSection
        profile={profile}
        meishiDoc={meishiDoc}
        draft={draft}
        onOpenWork={onOpenWork}
      />

      <View className="mt-6 px-4">
        <AvatarChangeButton showToast={showToast} />
      </View>

      <ProfileEditForm draft={draft} showToast={showToast} />

      <ProfilePublicSettings showToast={showToast} />

      <View
        className="mt-6 px-4"
        onLayout={(e) => onAnnictCardLayout(e.nativeEvent.layout.y)}
      >
        <AnnictConnectionCard surface="profile_card" />
      </View>

      {featureFlags.passkey && (
        <View className="mt-8 px-4">
          <Text className="mb-2 text-sm font-medium text-secondary">
            {t("セキュリティ")}
          </Text>
          <PasskeySection
            onSuccess={(message) => showToast({ type: "success", message })}
            onError={(message) => showToast({ type: "error", message })}
          />
        </View>
      )}

      <ProfileSettingsList />
      <View className="px-4">
        <MalAttribution />
      </View>

      <View className="mt-8 px-4">
        <Button
          label={t("サインアウト")}
          icon="log-out-outline"
          variant="secondary"
          onPress={() => signOut()}
          accessibilityLabel={t("サインアウト")}
          testID="sign-out-button"
        />
      </View>

      <DeleteAccountSection />

      <AppVersionFooter />
    </>
  );
}

function nowWatchingAnchorFor(
  meishiDoc: MeishiDocument | null,
  previewWidth: number,
): { left: number; bottom: number } {
  const doc = resolveMeishiDocument(meishiDoc);
  const cardHeight = previewWidth / doc.canvas.aspectRatio;
  const avatar = doc.elements.find(
    (el): el is ImageElement => el.type === "image" && el.source === "avatar",
  );
  if (!avatar) {
    return { left: previewWidth / 2, bottom: cardHeight + 4 };
  }
  return {
    left: (avatar.transform.x + avatar.transform.width / 2) * previewWidth,
    bottom: cardHeight - avatar.transform.y * cardHeight + 4,
  };
}

function MeishiPreviewSection({
  profile,
  meishiDoc,
  draft,
  onOpenWork,
}: {
  profile: Profile | undefined;
  meishiDoc: MeishiDocument | null;
  draft: ProfileDraft;
  onOpenWork: (work: WorkDetailSheetTarget) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const [previewWidth, setPreviewWidth] = useState(0);
  const nowWatching = profile?.nowWatching ?? null;
  return (
    <View className="px-4">
      <Text className="mb-0.5 text-sm font-medium text-secondary">
        {t("名刺プレビュー")}
      </Text>
      <ProfileMeishiHint />
      <View
        style={styles.meishiPreviewFrame}
        testID="meishi-preview-frame"
        onLayout={(e) => setPreviewWidth(e.nativeEvent.layout.width)}
      >
        <ProfileMeishiPreview
          username={draft.username || profile?.username || t("ユーザー")}
          bio={draft.bio}
          favoriteQuote={draft.favoriteQuote}
          profileImageUrl={profile?.profileImageUrl}
          profileUrl={buildProfileUrl(profile?.id)}
          document={meishiDoc}
        />
        {nowWatching && previewWidth > 0 ? (
          <View
            pointerEvents="box-none"
            style={[
              styles.nowWatchingAnchor,
              nowWatchingAnchorFor(meishiDoc, previewWidth),
            ]}
          >
            <NowWatchingBubble
              nowWatching={nowWatching}
              onPress={() => onOpenWork(nowWatching)}
              testID="now-watching-bubble"
            />
          </View>
        ) : null}
      </View>
      <Text className="mt-2 text-xs text-muted">
        {t(
          "名刺一覧で「既定」にした名刺がここに表示されます。まだ名刺が無いときは既定のデザインで表示され、公開プロフィールにも同じ名刺が出ます",
        )}
      </Text>
      <TouchableOpacity
        className="mt-3 items-center rounded-xl bg-primary-soft py-3"
        onPress={() => router.push("/meishi")}
        accessibilityRole="button"
        accessibilityLabel={t("名刺一覧を開く")}
      >
        <View className="flex-row items-center gap-1.5">
          <Ionicons
            name="albums-outline"
            size={16}
            color={colors.primaryText}
          />
          <Text className="font-semibold text-indigo-700 dark:text-indigo-300">
            {t("名刺一覧を開く")}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

function AvatarChangeButton({ showToast }: { showToast: ShowToast }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const uploadAvatar = useProfileAvatarUpload();

  function onChangeAvatar() {
    uploadAvatar.mutate(undefined, {
      onSuccess: (data) => {
        if (data) {
          haptics.success();
          showToast({ type: "success", message: t("画像を更新しました") });
        }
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
      className="items-center rounded-xl border border-dashed border-indigo-300 dark:border-indigo-700 bg-background py-4"
      onPress={onChangeAvatar}
      disabled={uploadAvatar.isPending}
      accessibilityRole="button"
      accessibilityLabel={t("プロフィール画像を変更")}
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
          className="rounded-lg border border-slate-200 dark:border-slate-600 bg-background px-3 py-2.5 text-foreground"
          maxLength={20}
          accessibilityLabel={t("ユーザー名入力")}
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
          className="rounded-lg border border-slate-200 dark:border-slate-600 bg-background px-3 py-2.5 text-foreground"
          maxLength={HANDLE_MAX_LENGTH}
          accessibilityLabel={t("ハンドル入力")}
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
          className="rounded-lg border border-slate-200 dark:border-slate-600 bg-background px-3 py-2.5 text-foreground"
          maxLength={500}
          accessibilityLabel={t("自己紹介入力")}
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
          className="rounded-lg border border-slate-200 dark:border-slate-600 bg-background px-3 py-2.5 text-foreground"
          maxLength={500}
          accessibilityLabel={t("好きなセリフ入力")}
        />
      </View>

      <View className="mt-2">
        <Button
          label={t("保存")}
          onPress={onSave}
          loading={updateProfile.isPending}
          accessibilityLabel={t("プロフィールを保存")}
        />
      </View>
    </View>
  );
}

function ProfilePublicSettings({ showToast }: { showToast: ShowToast }) {
  const { t } = useTranslation();
  const router = useRouter();
  const publicSettings = usePublicSettings();
  const { data: socialLinks } = useSocialLinks();
  const countLinks = (visibility: string) =>
    socialLinks?.items.filter((item) => item.visibility === visibility)
      .length ?? 0;

  const items: PublicSettingItem[] = [
    {
      key: "profile",
      label: t("プロフィールと名刺"),
      description: t(
        "公開にすると、ひろばの「みつける」に名刺が掲載され、共有リンクや名刺の公開画像から誰でもプロフィールを見られるようになります。非公開にするとこれらはすべて見られなくなります",
      ),
      visibility: publicSettings.profileVisibility,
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
      visibility: "friends",
      onPress: () => router.push("/social-links"),
    },
  ];

  return (
    <PublicSettingsSection
      items={items}
      pendingKey={publicSettings.pendingKey}
      onChange={(key, visibility) => {
        void publicSettings.toggle(key, visibility).then(
          () =>
            showToast({
              type: "success",
              message: t("公開設定を更新しました"),
            }),
          () =>
            showToast({
              type: "error",
              message: t("公開設定の更新に失敗しました"),
            }),
        );
      }}
    />
  );
}

function ProfileSettingsList() {
  const { t } = useTranslation();
  const router = useRouter();
  const danimeImportEnabled = useDanimeImportEnabled();
  const { data: episodeJob } = useDanimeEpisodeJob(danimeImportEnabled);

  const linkRow = (key: string, label: string, href: Href, a11y: string) => ({
    key,
    label,
    onPress: () => router.push(href),
    accessibilityLabel: a11y,
  });

  const sections = [
    ...(danimeImportEnabled
      ? [
          {
            key: "import",
            title: t("データの取り込み"),
            rows: [
              linkRow(
                "danime-import",
                t("dアニメストアから視聴履歴をインポート"),
                "/danime-import",
                t("dアニメストアからのインポートを開く"),
              ),
              ...(episodeJob
                ? [
                    linkRow(
                      "danime-episode-job",
                      t("話数記録: {{status}}", {
                        status: episodeJobStatusText(episodeJob, t),
                      }),
                      "/danime-import",
                      t("話数記録の進行状況を開く"),
                    ),
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      key: "analysis",
      title: t("分析"),
      rows: [
        linkRow(
          "analysis",
          t("AI 視聴傾向分析"),
          "/analysis",
          t("AI 視聴傾向分析を開く"),
        ),
      ],
    },
    {
      key: "achievements",
      title: t("実績"),
      rows: [
        linkRow(
          "achievements",
          t("実績バッジ"),
          "/achievements",
          t("実績バッジ一覧を開く"),
        ),
      ],
    },
    ...(pushNotifications.isSupported
      ? [
          {
            key: "notifications",
            title: t("通知"),
            rows: [
              linkRow(
                "notification-settings",
                t("プッシュ通知"),
                "/notification-settings",
                t("通知の設定を開く"),
              ),
            ],
          },
        ]
      : []),
    {
      key: "privacy-safety",
      title: t("プライバシーと安全"),
      rows: [
        linkRow(
          "blocked-users",
          t("ブロック中のユーザー"),
          "/blocked-users",
          t("ブロック中のユーザーを開く"),
        ),
      ],
    },
    {
      key: "about",
      title: t("このアプリについて"),
      rows: [
        linkRow(
          "changelog",
          t("機能一覧・更新情報"),
          "/changelog",
          t("機能一覧・更新情報を開く"),
        ),
      ],
    },
    {
      key: "legal",
      title: t("法務情報"),
      rows: [
        linkRow(
          "privacy",
          t("プライバシーポリシー"),
          "/privacy",
          t("プライバシーポリシーを開く"),
        ),
        linkRow("terms", t("利用規約"), "/terms", t("利用規約を開く")),
        linkRow("support", t("サポート"), "/support", t("サポートを開く")),
      ],
    },
    ...(__DEV__
      ? [
          {
            key: "design-system",
            title: "開発",
            rows: [
              linkRow(
                "design-system",
                "デザインシステム",
                "/dev/design-system",
                "トークンと部品の一覧を開く",
              ),
            ],
          },
        ]
      : []),
    ...(process.env.EXPO_PUBLIC_NEARBY_SPIKE === "true"
      ? [
          {
            key: "dev",
            title: t("開発（試作）"),
            rows: [
              linkRow(
                "nearby-exchange",
                t("近づけて交換（試作）"),
                "/dev/nearby",
                t("近づけて交換の試作画面を開く"),
              ),
              linkRow(
                "nearby-exchange-stage",
                t("近づけて交換の演出（試作）"),
                "/dev/nearby-stage",
                t("近づけて交換の演出を確かめる画面を開く"),
              ),
            ],
          },
        ]
      : []),
  ];

  return <GroupedList sections={sections} />;
}

function ProfileToast({ toast, top }: { toast: Toast | null; top: number }) {
  const success = toast?.type === "success";
  return (
    <View
      testID="profile-toast-layer"
      pointerEvents="box-none"
      style={[styles.toastLayer, { top }]}
    >
      {toast ? (
        <View
          className={`mx-4 mt-2 rounded-lg px-4 py-3 shadow-md ${
            success ? "bg-green-50 dark:bg-green-950" : "bg-danger-soft"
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

function ProfileWorkDetailSheet({
  work,
  onClose,
}: {
  work: WorkDetailSheetTarget | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const favoriteIds = useFavoriteIds();
  const { toggle: toggleFavorite, isPending: isTogglingFavorite } =
    useToggleFavorite(favoriteIds, {
      onError: () =>
        alert(t("推しを更新できませんでした"), t("推しの更新に失敗しました"), {
          okLabel: "OK",
        }),
    });
  return (
    <AnimeWorkDetailSheet
      work={work}
      onClose={onClose}
      isFavorite={work != null && favoriteIds.has(work.annictWorkId)}
      isTogglingFavorite={isTogglingFavorite}
      onToggleFavorite={() => {
        if (work) toggleFavorite(work.annictWorkId);
      }}
      onOpenCharacterTierList={(target) => {
        trackEvent("character_tier_open");
        router.push({
          pathname: "/tier-list",
          params: {
            kind: "character",
            workId: String(target.annictWorkId),
            workTitle: target.title,
          },
        });
      }}
    />
  );
}

const styles = StyleSheet.create({
  loadingContent: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  meishiPreviewFrame: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  nowWatchingAnchor: {
    position: "absolute",
    transform: [{ translateX: "-50%" }],
    alignItems: "center",
  },
  toastLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
});
