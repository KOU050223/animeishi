import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "@/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { webUrl } from "@/lib/webUrl";
import { alert, confirm } from "@/lib/dialog";
import { haptics } from "@/lib/haptics";
import { useWorkCatalogAccess } from "@/features/annict";
import { AnnictSoftGate } from "@/features/annict/components/AnnictSoftGate";
import { BackButton, Input } from "@/components/ui";
import { WorkAddSheet } from "@/features/tier-lists/components/WorkAddSheet";
import { WorkThumbnail } from "@/components/anime-list/WorkThumbnail";
import { WorkDetailPressable } from "@/components/anime-list/WorkDetailPressable";
import { useThemeColors } from "@/lib/theme";
import { featureFlags } from "@/lib/featureFlags";
import { buildWorkListShareUrl } from "@/features/work-lists/shareUrl";
import type { TierItem } from "@/features/tier-lists/types";
import type { WorkListEntry } from "@/features/work-lists/types";
import {
  useSavedWorkList,
  useSaveWorkList,
  useShareWorkList,
  useUnshareWorkList,
} from "@/features/work-lists/useWorkLists";

/**
 * オリジナル作品リストの編集画面（issue #349）。
 *
 * タイトル・説明を付けて、検索した作品を順位付きで並べる。
 * 「このリストで Tier 表を作る」は #348 の作成画面へ workIds で作品を
 * 引き継ぐ。共有は視聴履歴と同じくトークン URL の発行・コピー・解除。
 *
 * ルートパラメータ:
 * - `id` : 既存のリストを開く（work-lists 一覧からの遷移）。無ければ新規作成。
 */

/** API のタイトル上限（workListSaveSchema.max(50)）と揃える。 */
const TITLE_MAX_LENGTH = 50;
/** API の説明上限（workListSaveSchema.max(500)）と揃える。 */
const DESCRIPTION_MAX_LENGTH = 500;
/** 「コピーしました」表示の継続時間。 */
const COPIED_LABEL_MS = 2000;

export type WorkListScreenParams = { id?: string };

type SavedWorkList = ReturnType<typeof useSavedWorkList>["data"];

function positiveIdOrNull(raw: string | undefined): number | null {
  const id = raw ? Number(raw) : NaN;
  return Number.isFinite(id) && id > 0 ? id : null;
}

function entriesOf(saved: SavedWorkList): WorkListEntry[] {
  return (saved?.items ?? []).map((item) => ({
    id: item.annictWorkId,
    title: item.title,
    imageUrl: item.hostedImageUrl,
  }));
}

/** workId の作品を direction（-1 で上、1 で下）へ 1 つ動かした並び。 */
function moveEntry(
  list: WorkListEntry[],
  workId: number,
  direction: -1 | 1,
): WorkListEntry[] {
  const index = list.findIndex((w) => w.id === workId);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  if (moved === undefined) return list;
  next.splice(nextIndex, 0, moved);
  return next;
}

/**
 * 編集中のリスト（タイトル・説明・作品・公開設定）。保存済みデータで
 * 状態を差し替える。編集中（isDirty）は上書きしない（tier-list（kind=custom）と
 * 同じく、effect での同期 setState を避けるためレンダー中に調整する）。
 * 新規（id 無し）は初期値のまま。
 */
function useWorkListDraft(
  listId: number | null,
  saved: SavedWorkList,
  isSavedLoading: boolean,
) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [works, setWorks] = useState<WorkListEntry[]>([]);
  // ひろばの公開一覧に載せるか（issue #422）。共有 URL とは独立した設定。
  const [isPublic, setIsPublic] = useState(false);
  // 未保存の変更があるか。保存ボタンの活性と「保存済み」表示の出し分けに使う。
  const [isDirty, setIsDirty] = useState(false);
  const [hydrated, setHydrated] = useState<{
    id: number | null;
    saved: SavedWorkList;
  } | null>(null);
  if (
    !isSavedLoading &&
    (hydrated?.id !== listId || (!isDirty && hydrated.saved !== saved))
  ) {
    setHydrated({ id: listId, saved });
    setTitle(saved?.title ?? "");
    setDescription(saved?.description ?? "");
    setIsPublic(saved?.isPublic ?? false);
    setWorks(entriesOf(saved));
    setIsDirty(false);
  }

  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setIsDirty(true);
    };

  return {
    title,
    description,
    works,
    isPublic,
    isDirty,
    setTitle: edited(setTitle),
    setDescription: edited(setDescription),
    setIsPublic: edited(setIsPublic),
    updateWorks: edited((update: (prev: WorkListEntry[]) => WorkListEntry[]) =>
      setWorks(update),
    ),
    markSaved: () => setIsDirty(false),
  };
}

type WorkListDraft = ReturnType<typeof useWorkListDraft>;

export function WorkListScreen({ params }: { params: WorkListScreenParams }) {
  return <WorkListEditor initialId={positiveIdOrNull(params.id)} />;
}

// 作品の検索・追加は本人の Annict トークンか共用トークンが要る（issue #561）。
// どちらも無いと作品を集められないため、連携誘導を最優先で出す（tier-list（kind=custom）と同じ）。
function WorkListAccessGate({ loading }: { loading: boolean }) {
  const colors = useThemeColors();
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  }
  return (
    <AnnictSoftGate
      description="作品リストには Annict との連携が必要です。連携すると作品を検索して追加できます。"
      surface="work_list"
      testID="work-list-soft-gate"
    />
  );
}

function goBackFromWorkList(router: ReturnType<typeof useRouter>) {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace("/work-lists");
}

// 戻るボタンはネイティブヘッダー側（issue #395 Phase 2）。headerLeft を
// 自前で出すのは、未保存時の確認ダイアログ付き handleBack と
// E2E が参照する testID を維持するため。
function WorkListScreenOptions({
  onBack,
  title,
}: {
  onBack: () => void;
  title: string;
}) {
  const { t } = useTranslation();
  return (
    <Stack.Screen
      options={{
        title,
        headerBackVisible: false,
        headerLeft: () => (
          <BackButton
            onPress={onBack}
            accessibilityLabel={t("戻る")}
            testID="work-list-back"
          />
        ),
      }}
    />
  );
}

function workListActionState({
  listId,
  saved,
  isSavedLoading,
  title,
  isDirty,
  isSaving,
  isSharing,
}: {
  listId: number | null;
  saved: SavedWorkList;
  isSavedLoading: boolean;
  title: string;
  isDirty: boolean;
  isSaving: boolean;
  isSharing: boolean;
}) {
  // 詳細取得の完了前に保存すると空の内容で全置換し、既存の作品が消える。
  // 404（削除済み）のリストも PUT が失敗するだけなので、id 指定では
  // saved が確定するまで保存・共有を開始させない（tier-list（kind=custom）と同じ）。
  const savedMissing = listId !== null && !isSavedLoading && !saved;
  const inputDisabled =
    isSavedLoading || savedMissing || title.trim().length === 0;
  return {
    saveDisabled: !isDirty || isSaving || inputDisabled,
    shareDisabled: isSharing || isSaving || inputDisabled,
  };
}

function WorkListEditor({ initialId }: { initialId: number | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { canBrowseWorks, isLoading: isAccessLoading } = useWorkCatalogAccess();

  // 新規作成の最初の保存（POST）で id が確定する。以降の保存は PUT に
  // 切り替わるよう、確定した id を画面状態として持つ（tier-list（kind=custom）
  // と同じく URL は書き換えない）。
  const [listId, setListId] = useState<number | null>(initialId);
  const { data: saved, isLoading: isSavedLoading } = useSavedWorkList(listId);
  const save = useSaveWorkList();
  const share = useShareWorkList();
  const draft = useWorkListDraft(listId, saved, isSavedLoading);
  const { title, description, works, isPublic, isDirty } = draft;
  const [isSharing, setIsSharing] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const saveSourceRef = useRef({ listId, title, description, works, isPublic });
  useEffect(() => {
    saveSourceRef.current = { listId, title, description, works, isPublic };
  });

  const editingDisabled = isSharing || save.isPending;
  // 共有・保存の最中は編集を受け付けない。
  const guarded =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      if (!editingDisabled) fn(...args);
    };

  // 検索シートから選ばれた作品を末尾に追加する。
  // シートの onAdd は TierItem（imageUrl が optional）で渡ってくるため
  // ここで WorkListEntry の形に寄せる。
  const handleAddWork = guarded((work: TierItem) =>
    draft.updateWorks((prev) =>
      prev.some((w) => w.id === work.id)
        ? prev
        : [
            ...prev,
            { id: work.id, title: work.title, imageUrl: work.imageUrl ?? null },
          ],
    ),
  );

  const handleBack = () => {
    const goBack = () => goBackFromWorkList(router);
    if (!isDirty) {
      goBack();
      return;
    }
    confirm(
      t("保存していない変更があります"),
      t("このまま戻ると編集した内容は失われます。"),
      goBack,
      {
        confirmLabel: t("破棄して戻る"),
        cancelLabel: t("編集を続ける"),
        destructive: true,
      },
    );
  };

  const { saveDisabled, shareDisabled } = workListActionState({
    listId,
    saved,
    isSavedLoading,
    title,
    isDirty,
    isSaving: save.isPending,
    isSharing,
  });

  const saveInput = (cur: typeof saveSourceRef.current) => ({
    id: cur.listId ?? undefined,
    title: cur.title,
    description: cur.description,
    isPublic: cur.isPublic,
    items: cur.works.map((w) => ({ annictWorkId: w.id })),
  });

  const handleSave = () => {
    // ボタン無効化とは別に中側でも弾く（読み込み完了を待たずに
    // 空の内容で全置換されるのを防ぐ）。
    if (saveDisabled) return;
    save.mutate(saveInput({ listId, title, description, works, isPublic }), {
      onSuccess: (data) => {
        haptics.success();
        setListId(data.id);
        draft.markSaved();
      },
    });
  };

  // 共有は「保存された内容」を公開するため、未保存変更があっても
  // 先に保存してからトークンを発行する（tier-list（kind=custom）と同じ流れ）。
  // React Compiler は finally 句を持つ try を最適化対象にできないため、
  // 失敗は catch で握りつぶしてから状態を戻す（react-doctor）。
  const handleShare = async () => {
    if (shareDisabled) return;
    setIsSharing(true);
    await save
      .mutateAsync(saveInput(saveSourceRef.current))
      .then(async (savedData) => {
        setListId(savedData.id);
        draft.markSaved();
        await share.mutateAsync(savedData.id);
      })
      .catch(() =>
        alert(t("共有に失敗しました"), t("時間をおいて再度お試しください。"), {
          okLabel: "OK",
        }),
      );
    setIsSharing(false);
  };

  // リスト内の作品を #348 の作成画面へ引き継ぐ。作品は検索追加時点で
  // annict_works にキャッシュ済みなので、未保存の並びでも解決できる。
  const handleCreateTierList = () => {
    if (works.length === 0) return;
    router.push({
      pathname: "/tier-list",
      params: {
        kind: "custom",
        workIds: works.map((w) => w.id).join(","),
      },
    });
  };

  const shareToken = saved?.shareToken ?? null;

  // 連携の確認中・未連携の間もこのコンポーネントは残し、下書きを捨てない
  // （連携状態が揺れて戻ったときに未保存の編集が消えないようにする）。
  if (isAccessLoading || !canBrowseWorks) {
    return (
      <SafeAreaView
        className="flex-1 bg-white dark:bg-slate-900"
        edges={["bottom"]}
      >
        <WorkListScreenOptions onBack={handleBack} title={t("作品リスト")} />
        <WorkListAccessGate loading={isAccessLoading} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      className="flex-1 bg-white dark:bg-slate-900"
      edges={["bottom"]}
    >
      <WorkListScreenOptions onBack={handleBack} title={t("作品リスト")} />
      <View className="w-full max-w-2xl flex-1 self-center px-6 pb-4 pt-4">
        <WorkListActions
          isSharing={isSharing}
          shareDisabled={shareDisabled}
          isSaving={save.isPending}
          saveDisabled={saveDisabled}
          isDirty={isDirty}
          onShare={() => void handleShare()}
          onSave={handleSave}
        />
        {save.isError && (
          <Text className="mb-2 text-center text-xs text-danger">
            {t("保存に失敗しました")}
          </Text>
        )}

        <WorkListMetaFields
          draft={draft}
          editingDisabled={editingDisabled}
          guarded={guarded}
        />

        <WorkListItems
          loading={isSavedLoading}
          works={works}
          editingDisabled={editingDisabled}
          onMove={guarded((workId: number, direction: -1 | 1) =>
            draft.updateWorks((prev) => moveEntry(prev, workId, direction)),
          )}
          onRemove={guarded((workId: number) =>
            draft.updateWorks((prev) => prev.filter((w) => w.id !== workId)),
          )}
        />

        <TouchableOpacity
          className="mt-3 items-center rounded-lg border border-slate-300 py-3 dark:border-slate-600"
          onPress={() => setAddSheetOpen(true)}
          disabled={editingDisabled}
          accessibilityRole="button"
          accessibilityLabel={t("作品を追加")}
          testID="work-list-add"
        >
          <Text className="text-sm font-semibold text-secondary">
            {t("＋ 作品を追加")}
          </Text>
        </TouchableOpacity>

        {/* 自由 Tier は機能フラグで段階公開（issue #724）。 */}
        {featureFlags.customTierList ? (
          <CreateTierListButton
            disabled={works.length === 0}
            onPress={handleCreateTierList}
          />
        ) : null}

        {/* 共有 URL（発行済みのときだけ表示。視聴履歴の共有と同じ方式） */}
        {shareToken && listId !== null ? (
          <WorkListShareUrl
            listId={listId}
            shareUrl={buildWorkListShareUrl(shareToken, webUrl)}
          />
        ) : null}
      </View>

      <WorkAddSheet
        visible={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        onAdd={handleAddWork}
        existingWorkIds={new Set(works.map((w) => w.id))}
        heading={t("作品を追加")}
        description={t(
          "タイトルで検索してリストの末尾に追加できます。並び順はあとから変更できます",
        )}
        actionLabel={t("追加")}
        scrimAccessibilityLabel={t("作品の追加を閉じる")}
      />
    </SafeAreaView>
  );
}

function WorkListActions({
  isSharing,
  shareDisabled,
  isSaving,
  saveDisabled,
  isDirty,
  onShare,
  onSave,
}: {
  isSharing: boolean;
  shareDisabled: boolean;
  isSaving: boolean;
  saveDisabled: boolean;
  isDirty: boolean;
  onShare: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="mb-3 flex-row items-center justify-end">
      <View className="flex-row items-center gap-2">
        <ActionButton
          label={t("共有")}
          busy={isSharing}
          disabled={shareDisabled}
          onPress={onShare}
          accessibilityLabel={t("作品リストを共有")}
          testID="work-list-share"
        />
        <ActionButton
          label={isDirty ? t("保存") : t("保存済み")}
          busy={isSaving}
          disabled={saveDisabled}
          onPress={onSave}
          accessibilityLabel={t("作品リストを保存")}
          testID="work-list-save"
        />
      </View>
    </View>
  );
}

function ActionButton({
  label,
  busy,
  disabled,
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  testID: string;
}) {
  return (
    <TouchableOpacity
      className={`rounded-lg px-4 py-2 ${
        disabled ? "bg-indigo-300 dark:bg-indigo-800" : "bg-indigo-600"
      }`}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      testID={testID}
    >
      {busy ? (
        <ActivityIndicator size="small" color="#ffffff" />
      ) : (
        <Text
          className={`text-sm font-semibold ${
            disabled ? "text-foreground" : "text-white"
          }`}
        >
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

function WorkListMetaFields({
  draft,
  editingDisabled,
  guarded,
}: {
  draft: WorkListDraft;
  editingDisabled: boolean;
  guarded: <A extends unknown[]>(
    fn: (...args: A) => void,
  ) => (...args: A) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <>
      {/* タイトルはリスト名そのもの。保存の前提（空不可・50 文字）を
          入力側に置く（tier-list（kind=custom）と同じ考え方）。 */}
      <Input
        value={draft.title}
        onChangeText={guarded(draft.setTitle)}
        placeholder={t("リスト名（例: 必修アニメリスト）")}
        maxLength={TITLE_MAX_LENGTH}
        testID="work-list-title"
        className="rounded-lg border border-slate-300 p-3 text-base text-foreground dark:border-slate-600"
      />
      <Input
        value={draft.description}
        onChangeText={guarded(draft.setDescription)}
        placeholder={t("説明（任意）")}
        maxLength={DESCRIPTION_MAX_LENGTH}
        multiline
        numberOfLines={2}
        testID="work-list-description"
        className="mt-2 rounded-lg border border-slate-300 p-3 text-base text-foreground dark:border-slate-600"
      />

      {/* 公開設定（issue #422）。ON にするとひろば「みつける」の
          公開一覧に載り、誰でも見られていいね・通報できるようになる。
          共有 URL（share_token）とは独立した設定で、URL だけ配りたい
          場合は OFF のまま共有できる。切り替えは保存で確定する。 */}
      <View className="mt-3 flex-row items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-700">
        <View className="mr-3 flex-1">
          <Text className="text-sm font-medium text-foreground">
            {t("ひろばに公開する")}
          </Text>
          <Text className="mt-0.5 text-xs text-muted">
            {draft.isPublic
              ? t("公開中。ひろばの一覧に表示されます")
              : t("非公開。共有 URL を知る人だけが見られます")}
          </Text>
        </View>
        <Switch
          value={draft.isPublic}
          onValueChange={guarded(draft.setIsPublic)}
          disabled={editingDisabled}
          trackColor={{
            false: colors.surfaceMuted,
            true: colors.primaryText,
          }}
          accessibilityLabel={t("ひろばに公開する")}
          testID="work-list-public-toggle"
        />
      </View>
    </>
  );
}

function WorkListItems({
  loading,
  works,
  editingDisabled,
  onMove,
  onRemove,
}: {
  loading: boolean;
  works: WorkListEntry[];
  editingDisabled: boolean;
  onMove: (workId: number, direction: -1 | 1) => void;
  onRemove: (workId: number) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={colors.textMuted} />
        <Text className="mt-2 text-sm text-muted">
          {t("作品リストを読み込んでいます")}
        </Text>
      </View>
    );
  }
  return (
    <FlatList
      className="mt-3 flex-1"
      data={works}
      keyExtractor={(item) => String(item.id)}
      ListEmptyComponent={
        <Text className="mt-8 text-center text-sm text-muted">
          {t("作品がありません。下の「作品を追加」から検索して追加できます")}
        </Text>
      }
      renderItem={({ item, index }) => (
        <WorkListRow
          item={item}
          rank={index + 1}
          canMoveUp={!editingDisabled && index > 0}
          canMoveDown={!editingDisabled && index < works.length - 1}
          editingDisabled={editingDisabled}
          onMove={(direction) => onMove(item.id, direction)}
          onRemove={() => onRemove(item.id)}
        />
      )}
    />
  );
}

function WorkListRow({
  item,
  rank,
  canMoveUp,
  canMoveDown,
  editingDisabled,
  onMove,
  onRemove,
}: {
  item: WorkListEntry;
  rank: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  editingDisabled: boolean;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  return (
    <View
      className="flex-row items-center gap-3 border-b border-slate-100 py-2 dark:border-slate-800"
      testID={`work-list-item-${item.id}`}
    >
      <Text className="w-6 text-right text-sm font-semibold text-muted">
        {rank}
      </Text>
      <WorkDetailPressable
        work={{
          annictWorkId: item.id,
          title: item.title,
          hostedImageUrl: item.imageUrl,
        }}
        className="flex-row flex-1 items-center gap-3"
      >
        <WorkThumbnail
          uri={item.imageUrl}
          title={item.title}
          width={36}
          height={50}
        />
        <Text className="flex-1 text-sm text-foreground" numberOfLines={2}>
          {item.title}
        </Text>
      </WorkDetailPressable>
      {/* 並べ替えはドラッグではなく上下ボタン。web / native で
          同じ操作系にし、長いリストでも確実に動かせるようにする。 */}
      <TouchableOpacity
        onPress={() => onMove(-1)}
        disabled={!canMoveUp}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}を上に移動", { title: item.title })}
        testID={`work-list-move-up-${item.id}`}
        className="p-1"
      >
        <Ionicons
          name="chevron-up"
          size={18}
          color={canMoveUp ? colors.primaryText : colors.textMuted}
        />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onMove(1)}
        disabled={!canMoveDown}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}を下に移動", { title: item.title })}
        testID={`work-list-move-down-${item.id}`}
        className="p-1"
      >
        <Ionicons
          name="chevron-down"
          size={18}
          color={canMoveDown ? colors.primaryText : colors.textMuted}
        />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onRemove}
        disabled={editingDisabled}
        accessibilityRole="button"
        accessibilityLabel={t("{{title}}をリストから外す", {
          title: item.title,
        })}
        testID={`work-list-remove-${item.id}`}
        className="p-1"
      >
        <Ionicons name="close" size={18} color={colors.danger} />
      </TouchableOpacity>
    </View>
  );
}

function CreateTierListButton({
  disabled,
  onPress,
}: {
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      className={`mt-2 items-center rounded-lg border py-3 ${
        disabled
          ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/50"
          : "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950"
      }`}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t("このリストで Tier 表を作る")}
      accessibilityState={{ disabled }}
      testID="work-list-create-tier"
    >
      <Text className="text-sm font-semibold text-success-text">
        {t("このリストで Tier 表を作る")}
      </Text>
    </TouchableOpacity>
  );
}

function WorkListShareUrl({
  listId,
  shareUrl,
}: {
  listId: number;
  shareUrl: string;
}) {
  const { t } = useTranslation();
  const unshare = useUnshareWorkList();
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const handleCopyUrl = async () => {
    try {
      await Clipboard.setStringAsync(shareUrl);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      setCopied(true);
      copiedTimerRef.current = setTimeout(
        () => setCopied(false),
        COPIED_LABEL_MS,
      );
    } catch {
      alert(
        t("コピーできませんでした"),
        t("URL を長押しして選択してください。"),
        { okLabel: "OK" },
      );
    }
  };

  const handleRevoke = () => {
    confirm(
      t("共有を解除"),
      t("この URL では作品リストを見られなくなります。解除しますか？"),
      () => {
        void unshare
          .mutateAsync(listId)
          .catch(() =>
            alert(
              t("解除できませんでした"),
              t("時間をおいて再度お試しください。"),
              { okLabel: "OK" },
            ),
          );
      },
      {
        confirmLabel: t("解除"),
        cancelLabel: t("キャンセル"),
        destructive: true,
      },
    );
  };

  return (
    <View className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <Text className="mb-1 text-xs text-muted">
        {t("共有 URL（知っている人は誰でもリストを見られます）")}
      </Text>
      <Text
        className="mb-2 text-xs text-foreground"
        numberOfLines={1}
        testID="work-list-share-url"
      >
        {shareUrl}
      </Text>
      <View className="flex-row gap-2">
        <TouchableOpacity
          className="flex-1 items-center rounded-lg border border-indigo-200 bg-indigo-50 py-1.5 dark:border-indigo-800 dark:bg-indigo-950"
          onPress={() => void handleCopyUrl()}
          accessibilityRole="button"
          accessibilityLabel={t("共有 URL をコピー")}
          testID="work-list-share-copy"
        >
          <Text className="text-xs font-medium text-primary-text">
            {copied ? t("コピーしました") : t("コピー")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          className="flex-1 items-center rounded-lg bg-red-50 py-1.5 dark:bg-red-950"
          onPress={handleRevoke}
          disabled={unshare.isPending}
          accessibilityRole="button"
          accessibilityLabel={t("共有 URL を解除")}
          testID="work-list-share-revoke"
        >
          <Text className="text-xs text-danger">{t("解除")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
