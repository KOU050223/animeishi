import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  View,
  type ViewInstance,
} from "react-native";
import { SafeAreaView } from "@mobile/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { webUrl } from "@mobile/lib/webUrl";
import { alert, confirm } from "@mobile/lib/dialog";
import { trackEvent } from "@mobile/lib/events";
import { haptics } from "@mobile/lib/haptics";
import { scheduleStoreReview } from "@mobile/features/store-review";
import { useWorkCatalogAccess } from "@mobile/features/annict";
import { AnnictSoftGate } from "@mobile/features/annict/components/AnnictSoftGate";
import { BackButton, Input } from "@mobile/components/ui";
import { SeasonFilter } from "@mobile/features/works/components/SeasonFilter";
import {
  adjacentSeasonParams,
  currentSeason,
  parseSeasonParam,
  toSeasonParam,
  type SeasonKey,
} from "@mobile/components/anime-list/animeListUtils";
import { TierBoard } from "@mobile/features/tier-lists/components/TierBoard";
import { useOpenWorkDetail } from "@mobile/features/works/workDetailContext";
import {
  TierBoardSnapshot,
  type SnapshotItem,
} from "@mobile/features/tier-lists/components/TierBoardSnapshot";
import { TierListMetaFields } from "@mobile/features/tier-lists/components/TierListMetaFields";
import { useTierListStyles } from "@mobile/features/tier-lists/components/tierListStyles";
import { useThemeColors } from "@mobile/lib/theme";
import {
  mergeBoardItems,
  toSaveItems,
} from "@mobile/features/tier-lists/board";
import {
  boardEditorReducer,
  editorBoardFromSaved,
  emptyEditorBoard,
  initialBoardEditorState,
  isBoardDirty,
  type BoardEditorAction,
  type EditorBoard,
} from "@mobile/features/tier-lists/boardEditor";
import {
  defaultCharacterTierListTitle,
  defaultTierListTitle,
} from "@mobile/features/tier-lists/defaults";
import {
  buildTierListShareUrl,
  captureTierListImageFile,
  presentTierShareOptions,
  shareTierListImage,
  shareTierListViaUrl,
  useTierUrlShare,
  withRenderedTierSnapshot,
} from "@mobile/features/tier-lists/share";
import type { TierItem } from "@mobile/features/tier-lists/types";
import type { TranslationKey } from "@mobile/lib/i18n/keys";
import type { TierListKind } from "@mobile/features/tier-lists/useMergedTierLists";
import type { TierListScope } from "@mobile/lib/queries/tierLists";
import { useSeasonWorks } from "@mobile/features/tier-lists/useSeasonWorks";
import { useWorkCharacters } from "@mobile/features/tier-lists/useWorkCharacters";
import { useWorksLookup } from "@mobile/features/tier-lists/useWorksLookup";
import { usePrefetchSeasonWorks } from "@mobile/features/works/useAnimeList";
import {
  useSavedTierList,
  useSaveTierList,
  useShareTierList,
} from "@mobile/features/tier-lists/useTierList";

const TITLE_MAX_LENGTH = 50;

function parseWorkIdsParam(raw: string | undefined): number[] {
  if (!raw) return [];
  const ids = raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return [...new Set(ids)];
}

export type TierListScreenParams = {
  kind?: string;
  season?: string;
  workId?: string;
  workTitle?: string;
  id?: string;
  workIds?: string;
};

const KIND_TEXT = {
  season: {
    gateDescription:
      "Tier 表の作成には Annict との連携が必要です。連携するとシーズンの全作品を並べ替えられます。",
    gateSurface: "tier_list",
    hint: "作品をタップしてメニューから移動できます。長押しドラッグでも移動できます。tier 名はタップで変更できます",
    loading: "シーズンの作品を集めています",
    candidatesError: "シーズンの作品を取得できませんでした",
    trayEmpty: "すべての作品を配置しました",
  },
  character: {
    gateDescription:
      "キャラクター Tier 表の作成には Annict との連携が必要です。連携すると作品のキャラクターを並べ替えられます。",
    gateSurface: "character_tier_list",
    hint: "キャラクターは作品のキャストから読み込まれます。タップまたは長押しドラッグで tier を移動でき、tier 名はタップで変更できます",
    loading: "キャラクターを集めています",
    candidatesError: "キャラクターを取得できませんでした",
    trayEmpty: "すべてのキャラクターを配置しました",
  },
  custom: {
    gateDescription:
      "自由作成の Tier 表には Annict との連携が必要です。連携すると作品を検索して追加できます。",
    gateSurface: "custom_tier_list",
    hint: "作品を検索して追加し、タップまたは長押しドラッグで tier を移動できます。tier 名はタップで変更できます",
    loading: "Tier 表を読み込んでいます",
    candidatesError: "シーズンの作品を取得できませんでした",
    trayEmpty: "作品を検索して追加できます",
  },
} as const satisfies Record<TierListKind, unknown>;

function resolveKind(raw: string | undefined): TierListKind {
  return raw === "character" || raw === "custom" ? raw : "season";
}

function positiveIdOrNull(raw: string | undefined): number | null {
  const id = raw ? Number(raw) : NaN;
  return Number.isFinite(id) && id > 0 ? id : null;
}

function useTierListTarget(params: TierListScreenParams) {
  const kind = resolveKind(params.kind);
  const initialSeason = parseSeasonParam(params.season) ?? currentSeason();
  const [year, setYear] = useState(initialSeason.year);
  const [seasonKey, setSeasonKey] = useState<SeasonKey>(initialSeason.key);
  const season = toSeasonParam(year, seasonKey);
  const workId = positiveIdOrNull(params.workId);
  const [listId, setListId] = useState<number | null>(() =>
    positiveIdOrNull(params.id),
  );
  return {
    kind,
    idPrefix: kind === "season" ? "tier-list" : (`${kind}-tier-list` as const),
    year,
    seasonKey,
    setSeason: (nextYear: number, nextKey: SeasonKey) => {
      setYear(nextYear);
      setSeasonKey(nextKey);
    },
    season,
    workId,
    listId,
    setListId,
    scope: tierListScope(kind, season, workId, listId),
  };
}

type TierListTarget = ReturnType<typeof useTierListTarget>;

function tierListScope(
  kind: TierListKind,
  season: string,
  workId: number | null,
  listId: number | null,
): TierListScope | null {
  if (kind === "season") return { kind: "season", season };
  if (kind === "character") {
    return workId !== null ? { kind: "character", annictWorkId: workId } : null;
  }
  return listId !== null ? { kind: "custom", id: listId } : null;
}

function useTierListCandidates(
  target: TierListTarget,
  workIdsParam: string | undefined,
) {
  const { kind, season, workId, listId } = target;
  const access = useWorkCatalogAccess();
  const seasonWorks = useSeasonWorks(kind === "season" ? season : "");
  const workCharacters = useWorkCharacters(
    kind === "character" ? workId : null,
  );
  const initialWorkIds =
    kind === "custom" && listId === null ? parseWorkIdsParam(workIdsParam) : [];
  const lookup = useWorksLookup(initialWorkIds);
  const lookupWorks = useMemo<TierItem[]>(
    () =>
      (lookup.data?.works ?? []).map((w) => ({
        id: w.annictWorkId,
        title: w.title,
        imageUrl: w.hostedImageUrl,
      })),
    [lookup.data],
  );

  usePrefetchSeasonWorks(
    adjacentSeasonParams(target.year, target.seasonKey),
    kind === "season" && access.canBrowseWorks && !seasonWorks.isLoading,
  );

  const source =
    kind === "season"
      ? seasonWorks
      : kind === "character"
        ? workCharacters
        : lookup;
  return {
    canBrowseWorks: access.canBrowseWorks,
    isAccessLoading: access.isLoading,
    seasonWorks: seasonWorks.works,
    characters: workCharacters.characters,
    characterWorkTitle: workCharacters.workTitle,
    lookupWorks,
    isLoading: source.isLoading,
    isError: source.isError,
  };
}

type TierListCandidates = ReturnType<typeof useTierListCandidates>;

function defaultTitleFor(
  kind: TierListKind,
  season: string,
  workTitle: string | null,
): string {
  if (kind === "season") return defaultTierListTitle(season);
  if (kind === "character") return defaultCharacterTierListTitle(workTitle);
  return "";
}

function useBoardEditor({
  kind,
  scope,
  defaultTitle,
  workTitle,
}: {
  kind: TierListKind;
  scope: TierListScope | null;
  defaultTitle: string;
  workTitle: string | null;
}) {
  const {
    data: saved,
    isLoading: isSavedLoading,
    isError: isSavedError,
  } = useSavedTierList(scope);
  const [editor, dispatch] = useReducer(
    boardEditorReducer,
    defaultTitle,
    (title) => initialBoardEditorState(emptyEditorBoard(title)),
  );
  const latestDraftRef = useRef(editor.draft);
  useEffect(() => {
    latestDraftRef.current = editor.draft;
  });

  const scopeKey = scope === null ? null : JSON.stringify(scope);
  const serverAction = serverSyncAction({
    editor,
    scopeKey,
    saved,
    isSavedLoading,
    isSavedError,
    defaultTitle,
  });
  if (serverAction) dispatch(serverAction);

  const unresolvedTitle = defaultCharacterTierListTitle(null);
  if (
    kind === "character" &&
    workTitle &&
    !saved &&
    (editor.base.title === unresolvedTitle ||
      editor.draft.title === unresolvedTitle)
  ) {
    dispatch({
      type: "replaceDefaultTitle",
      from: unresolvedTitle,
      to: defaultTitle,
    });
  }

  return {
    editor,
    dispatch,
    latestDraftRef,
    scopeKey,
    saved,
    isSavedLoading,
    isSavedError,
    isDirty: isBoardDirty(editor),
  };
}

type BoardEditorState = ReturnType<typeof initialBoardEditorState>;
type SavedTierList = ReturnType<typeof useSavedTierList>["data"];

function serverSyncAction({
  editor,
  scopeKey,
  saved,
  isSavedLoading,
  isSavedError,
  defaultTitle,
}: {
  editor: BoardEditorState;
  scopeKey: string | null;
  saved: SavedTierList;
  isSavedLoading: boolean;
  isSavedError: boolean;
  defaultTitle: string;
}): BoardEditorAction | null {
  if (isSavedLoading) {
    return editor.status !== "loading" ? { type: "serverLoading" } : null;
  }
  const unchanged =
    editor.scopeKey === scopeKey &&
    editor.source === saved &&
    editor.status === (isSavedError ? "error" : "ready");
  if (unchanged) return null;
  return {
    type: "serverLoaded",
    scopeKey,
    source: saved,
    board: editorBoardFromSaved(saved, defaultTitle),
    failed: isSavedError,
  };
}

function useBoardItems(
  kind: TierListKind,
  saved: SavedTierList,
  candidates: TierListCandidates,
  addedItems: TierItem[],
) {
  const savedBoardItems = useMemo<TierItem[]>(
    () =>
      (saved?.items ?? []).map((item) =>
        item.kind === "work"
          ? {
              id: item.annictWorkId,
              title: item.title,
              imageUrl: item.hostedImageUrl,
            }
          : { id: item.annictCharacterId, title: item.name, imageUrl: null },
      ),
    [saved],
  );
  const { characters, lookupWorks, seasonWorks } = candidates;
  return useMemo<TierItem[]>(() => {
    if (kind === "character") return mergeBoardItems(characters);
    if (kind === "custom")
      return mergeBoardItems(savedBoardItems, lookupWorks, addedItems);
    return mergeBoardItems(seasonWorks, savedBoardItems, addedItems);
  }, [kind, characters, savedBoardItems, lookupWorks, addedItems, seasonWorks]);
}

function buildSaveInput(
  target: TierListTarget,
  savedId: number | undefined,
  board: EditorBoard,
) {
  const { kind } = target;
  return {
    id: savedId ?? (kind === "custom" ? target.listId : undefined) ?? undefined,
    kind,
    season: kind === "season" ? target.season : undefined,
    annictWorkId: kind === "character" ? (target.workId ?? NaN) : undefined,
    title: board.title,
    description: board.description,
    isPublic: board.isPublic,
    tiers: board.tiers,
    items: toSaveItems(board.assignment, board.tiers).map((i) =>
      kind === "character"
        ? { annictCharacterId: i.itemId, tierKey: i.tierKey }
        : { annictWorkId: i.itemId, tierKey: i.tierKey },
    ),
  };
}

function useTierListSave({
  target,
  board,
  lookupWorks,
}: {
  target: TierListTarget;
  board: ReturnType<typeof useBoardEditor>;
  lookupWorks: TierItem[];
}) {
  const { t } = useTranslation();
  const { kind, listId, setListId, scope } = target;
  const { saved, isSavedLoading, isSavedError, isDirty, scopeKey } = board;
  const save = useSaveTierList(scope);
  const { title, assignment, addedItems } = board.editor.draft;

  const savedMissing =
    kind === "custom" && listId !== null && !isSavedLoading && !saved;
  const notSavable =
    isSavedLoading ||
    isSavedError ||
    savedMissing ||
    (kind === "custom" && title.trim().length === 0);
  const saveDisabled = !isDirty || save.isPending || notSavable;

  const applySaved = (sent: EditorBoard, data: { id: number }) => {
    if (data.id !== listId) setListId(data.id);
    board.dispatch({
      type: "saveSucceeded",
      scopeKey,
      savedScopeKey:
        kind === "custom"
          ? JSON.stringify({ kind: "custom", id: data.id })
          : scopeKey,
      sent,
    });
  };

  const handleSave = () => {
    if (saveDisabled) return;
    const doSave = () => {
      const sent = board.latestDraftRef.current;
      save.mutate(buildSaveInput(target, saved?.id, sent), {
        onSuccess: (data) => {
          haptics.success();
          applySaved(sent, data);
          scheduleStoreReview("tier_list");
        },
      });
    };
    const hasUnassignedAdded = [...addedItems, ...lookupWorks].some(
      (w) => !assignment.has(w.id),
    );
    if (!hasUnassignedAdded) {
      doSave();
      return;
    }
    confirm(
      t("未配置の追加作品があります"),
      t("未分類に残っている追加分は保存されず、このままだと消えます。"),
      doSave,
      { confirmLabel: t("このまま保存"), cancelLabel: t("編集を続ける") },
    );
  };

  const saveForShare = async () => {
    const sent = board.latestDraftRef.current;
    const savedData = await save.mutateAsync(
      buildSaveInput(target, saved?.id, sent),
    );
    applySaved(sent, savedData);
    return savedData;
  };

  return {
    isPending: save.isPending,
    isError: save.isError,
    saveDisabled,
    notSavable,
    handleSave,
    saveForShare,
  };
}

type TierListSave = ReturnType<typeof useTierListSave>;
type SavedItem = NonNullable<SavedTierList>["items"][number];

function snapshotItemOf(i: SavedItem): SnapshotItem {
  return i.kind === "work"
    ? {
        id: i.annictWorkId,
        tierKey: i.tierKey,
        title: i.title,
        imageUrl: i.hostedImageUrl,
      }
    : {
        id: i.annictCharacterId,
        tierKey: i.tierKey,
        title: i.name,
        imageUrl: i.imageUrl,
      };
}

function useTierListShare({
  scope,
  title,
  tiers,
  saveForShare,
}: {
  scope: TierListScope | null;
  title: string;
  tiers: EditorBoard["tiers"];
  saveForShare: TierListSave["saveForShare"];
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const styles = useTierListStyles();
  const share = useShareTierList(scope);
  const [isSharing, setIsSharing] = useState(false);
  const [snapshotItems, setSnapshotItems] = useState<SnapshotItem[] | null>(
    null,
  );
  const snapshotRef = useRef<ViewInstance>(null);
  const snapshotReadyRef = useRef<(() => void) | null>(null);

  const withRenderedSnapshot = <T,>(run: () => Promise<T>): Promise<T> =>
    withRenderedTierSnapshot({
      saveBoard: saveForShare,
      mapItem: snapshotItemOf,
      snapshotReadyRef,
      snapshotRef,
      setSnapshotItems,
      setIsSharing,
      renderFailedMessage: t("スナップショットの描画に失敗しました"),
      run,
    });

  const generateImageFile = () => {
    trackEvent("tier_image_generate");
    return withRenderedSnapshot(() =>
      captureTierListImageFile(snapshotRef, {
        title,
        backgroundColor: colors.background,
      }),
    );
  };

  const {
    beginShare,
    cancelShare,
    shareUrl: presentShareUrl,
    urlShareElement,
  } = useTierUrlShare({ tweetText: title, generateImageFile });

  const handleShareUrl = () =>
    shareTierListViaUrl({
      beginShare,
      cancelShare,
      setIsSharing,
      createShareUrl: async () => {
        const savedData = await saveForShare();
        const { shareToken } = await share.mutateAsync(savedData.id);
        return buildTierListShareUrl(shareToken, webUrl);
      },
      presentShareUrl,
      onFailure: () =>
        alert(t("共有に失敗しました"), t("時間をおいて再度お試しください。"), {
          okLabel: "OK",
        }),
    });

  const handleShareImage = () =>
    withRenderedSnapshot(() =>
      shareTierListImage(snapshotRef, {
        dialogTitle: title,
        backgroundColor: colors.background,
      }),
    ).catch(() =>
      alert(
        t("画像の共有に失敗しました"),
        t("時間をおいて再度お試しください。"),
        { okLabel: "OK" },
      ),
    );

  const openShareOptions = () => {
    trackEvent("tier_share_open");
    presentTierShareOptions({
      dialogTitle: t("Tier 表を共有"),
      urlLabel: t("URL を共有"),
      imageLabel: t("画像で共有"),
      cancelLabel: t("キャンセル"),
      onShareUrl: () => void handleShareUrl(),
      onShareImage: () => void handleShareImage(),
    });
  };

  const snapshotElement = snapshotItems ? (
    <View style={styles.snapshotOffscreen}>
      <TierBoardSnapshot
        ref={snapshotRef}
        title={title}
        tiers={tiers}
        items={snapshotItems}
        onReady={() => snapshotReadyRef.current?.()}
      />
    </View>
  ) : null;

  return {
    isSharing,
    openShareOptions,
    snapshotElement,
    urlShareElement,
  };
}

export function TierListScreen({ params }: { params: TierListScreenParams }) {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useTierListStyles();
  const colors = useThemeColors();
  const target = useTierListTarget(params);
  const { kind, idPrefix } = target;
  const candidates = useTierListCandidates(target, params.workIds);

  const workTitle = params.workTitle ?? candidates.characterWorkTitle ?? null;
  const board = useBoardEditor({
    kind,
    scope: target.scope,
    defaultTitle: defaultTitleFor(kind, target.season, workTitle),
    workTitle,
  });
  const saveState = useTierListSave({
    target,
    board,
    lookupWorks: candidates.lookupWorks,
  });
  const shareState = useTierListShare({
    scope: target.scope,
    title: board.editor.draft.title,
    tiers: board.editor.draft.tiers,
    saveForShare: saveState.saveForShare,
  });

  const confirmDiscard =
    (message: TranslationKey, confirmLabel: TranslationKey) =>
    (apply: () => void) => {
      if (!board.isDirty) {
        apply();
        return;
      }
      confirm(t("保存していない変更があります"), t(message), apply, {
        confirmLabel: t(confirmLabel),
        cancelLabel: t("編集を続ける"),
        destructive: true,
      });
    };

  const handleBack = () =>
    confirmDiscard(
      "このまま戻ると並べ替えた内容は失われます。",
      "破棄して戻る",
    )(() => {
      if (router.canGoBack()) {
        router.back();
        return;
      }
      router.replace(
        kind === "custom" ? "/tier-lists" : "/(tabs)/library?section=anime",
      );
    });

  const backBar = (
    <View style={styles.headerTop}>
      <BackButton
        onPress={handleBack}
        style={styles.backButton}
        accessibilityLabel={t("戻る")}
        testID={`${idPrefix}-back`}
      />
    </View>
  );

  if (kind === "character" && target.workId === null) {
    return (
      <TierListShell backBar={backBar}>
        <View style={styles.centered}>
          <Text style={styles.centeredText}>
            {t("対象の作品を特定できませんでした")}
          </Text>
        </View>
      </TierListShell>
    );
  }

  if (candidates.isAccessLoading) {
    return (
      <TierListShell backBar={backBar}>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.textMuted} />
        </View>
      </TierListShell>
    );
  }

  if (!candidates.canBrowseWorks) {
    return (
      <TierListShell backBar={backBar}>
        <AnnictSoftGate
          description={KIND_TEXT[kind].gateDescription}
          surface={KIND_TEXT[kind].gateSurface}
          testID={`${idPrefix}-soft-gate`}
        />
      </TierListShell>
    );
  }

  return (
    <TierListEditor
      target={target}
      candidates={candidates}
      board={board}
      saveState={saveState}
      shareState={shareState}
      backBar={backBar}
      confirmSeasonChange={confirmDiscard(
        "シーズンを切り替えると並べ替えた内容は失われます。",
        "破棄して切り替える",
      )}
    />
  );
}

function TierListShell({
  backBar,
  children,
}: {
  backBar: ReactNode;
  children: ReactNode;
}) {
  const styles = useTierListStyles();
  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>{backBar}</View>
      {children}
    </SafeAreaView>
  );
}

function TierListEditor({
  target,
  candidates,
  board,
  saveState,
  shareState,
  backBar,
  confirmSeasonChange,
}: {
  target: TierListTarget;
  candidates: TierListCandidates;
  board: ReturnType<typeof useBoardEditor>;
  saveState: TierListSave;
  shareState: ReturnType<typeof useTierListShare>;
  backBar: ReactNode;
  confirmSeasonChange: (apply: () => void) => void;
}) {
  const { t } = useTranslation();
  const openWork = useOpenWorkDetail();
  const styles = useTierListStyles();
  const { kind } = target;
  const { tiers, assignment, addedItems } = board.editor.draft;
  const { isSharing } = shareState;
  const boardItems = useBoardItems(kind, board.saved, candidates, addedItems);

  const isBusy = isSharing || saveState.isPending;
  const { dispatch } = board;
  const edit = (action: BoardEditorAction) => {
    if (!isBusy) dispatch(action);
  };

  const handleAssign = useCallback(
    (itemId: number, tierKey: string | null, beforeItemId?: number) => {
      if (!isBusy) dispatch({ type: "assign", itemId, tierKey, beforeItemId });
    },
    [isBusy, dispatch],
  );

  const handleAddWork = (work: TierItem) => {
    if (isBusy) return;
    if (boardItems.some((w) => w.id === work.id)) return;
    trackEvent("tier_work_add");
    dispatch({ type: "addItem", item: work });
  };

  const handleChangeSeason = (nextYear: number, nextSeasonKey: SeasonKey) => {
    const same = nextYear === target.year && nextSeasonKey === target.seasonKey;
    if (isSharing || same) return;
    confirmSeasonChange(() => target.setSeason(nextYear, nextSeasonKey));
  };

  const isCandidatesError =
    candidates.isError && (kind !== "custom" || boardItems.length === 0);

  const shareDisabled = isBusy || saveState.notSavable || candidates.isLoading;

  const handleShare = () => {
    if (shareDisabled) return;
    if (isCandidatesError) {
      alert(
        t("共有できません"),
        t(
          "Tier 表のデータを取得できませんでした。時間をおいて再度お試しください。",
        ),
        { okLabel: "OK" },
      );
      return;
    }
    shareState.openShareOptions();
  };

  const status = boardStatus({
    kind,
    isCandidatesError,
    isSavedError: board.isSavedError,
    isLoading: candidates.isLoading || board.isSavedLoading,
    candidatesEmpty: kind === "character" && candidates.characters.length === 0,
  });

  const boardHeader = (
    <TierListHeader
      target={target}
      board={board}
      saveState={saveState}
      isSharing={isSharing}
      shareDisabled={shareDisabled}
      backBar={backBar}
      onShare={handleShare}
      onEdit={edit}
      onChangeSeason={handleChangeSeason}
    />
  );

  return (
    <SafeAreaView style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      {status === "ready" ? (
        <TierBoard
          header={boardHeader}
          {...(kind === "character"
            ? {}
            : {
                onItemPress: (item: TierItem) =>
                  openWork({
                    annictWorkId: item.id,
                    title: item.title,
                    hostedImageUrl: item.imageUrl,
                  }),
                onAddItem: handleAddWork,
              })}
          tiers={tiers}
          items={boardItems}
          assignment={assignment}
          onAssign={handleAssign}
          onRenameTier={(tierKey, label) =>
            edit({ type: "renameTier", tierKey, label })
          }
          onAddTier={() => edit({ type: "addTier" })}
          onDeleteTier={(tierKey) => edit({ type: "deleteTier", tierKey })}
          onMoveTier={(tierKey, direction) =>
            edit({ type: "moveTier", tierKey, direction })
          }
          labelsEditable={!isBusy}
          trayEmptyLabel={t(KIND_TEXT[kind].trayEmpty)}
        />
      ) : (
        <>
          {boardHeader}
          <TierListStatus kind={kind} status={status} />
        </>
      )}

      {shareState.snapshotElement}

      {shareState.urlShareElement}
    </SafeAreaView>
  );
}

type BoardStatus =
  | "candidatesError"
  | "savedError"
  | "loading"
  | "empty"
  | "ready";

function boardStatus({
  kind,
  isCandidatesError,
  isSavedError,
  isLoading,
  candidatesEmpty,
}: {
  kind: TierListKind;
  isCandidatesError: boolean;
  isSavedError: boolean;
  isLoading: boolean;
  candidatesEmpty: boolean;
}): BoardStatus {
  if (isCandidatesError) return "candidatesError";
  if (isSavedError) return "savedError";
  if (isLoading) return "loading";
  if (kind === "character" && candidatesEmpty) return "empty";
  return "ready";
}

function TierListStatus({
  kind,
  status,
}: {
  kind: TierListKind;
  status: Exclude<BoardStatus, "ready">;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const colors = useThemeColors();
  if (status === "loading") {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.textMuted} />
        <Text style={styles.centeredText}>{t(KIND_TEXT[kind].loading)}</Text>
      </View>
    );
  }
  const message: Record<typeof status, TranslationKey> = {
    candidatesError: KIND_TEXT[kind].candidatesError,
    savedError: "保存済みの tier 表を取得できませんでした",
    empty: "この作品のキャラクターが見つかりませんでした",
  };
  return (
    <View style={styles.centered}>
      <Text style={styles.centeredText}>{t(message[status])}</Text>
    </View>
  );
}

function TierListHeader({
  target,
  board,
  saveState,
  isSharing,
  shareDisabled,
  backBar,
  onShare,
  onEdit,
  onChangeSeason,
}: {
  target: TierListTarget;
  board: ReturnType<typeof useBoardEditor>;
  saveState: TierListSave;
  isSharing: boolean;
  shareDisabled: boolean;
  backBar: ReactNode;
  onShare: () => void;
  onEdit: (action: BoardEditorAction) => void;
  onChangeSeason: (year: number, seasonKey: SeasonKey) => void;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const { kind, idPrefix } = target;
  const { title, description, isPublic } = board.editor.draft;
  return (
    <>
      <View style={styles.header}>
        {backBar}
        <TierListTitle
          kind={kind}
          title={title}
          idPrefix={idPrefix}
          onChange={(next) => onEdit({ type: "setTitle", title: next })}
        />
        <TierListMetaFields
          description={description}
          onChangeDescription={(next) =>
            onEdit({ type: "setDescription", description: next })
          }
          isPublic={isPublic}
          shareToken={board.saved?.shareToken ?? null}
          onChangeIsPublic={(next) =>
            onEdit({ type: "setIsPublic", isPublic: next })
          }
          disabled={
            isSharing ||
            saveState.isPending ||
            board.isSavedLoading ||
            board.isSavedError
          }
          testIDPrefix={idPrefix}
        />
        <Text style={styles.headerHint}>{t(KIND_TEXT[kind].hint)}</Text>
        <TierListActions
          idPrefix={idPrefix}
          isSharing={isSharing}
          shareDisabled={shareDisabled}
          saveState={saveState}
          isDirty={board.isDirty}
          onShare={onShare}
        />
        {kind === "character" ? (
          <Text style={styles.headerHint}>
            {t(
              "「共有」は閲覧用リンクや画像の発行、「保存」は編集内容の保存です",
            )}
          </Text>
        ) : null}
      </View>

      {kind === "season" ? (
        <SeasonFilter
          year={target.year}
          season={target.seasonKey}
          onChange={onChangeSeason}
        />
      ) : null}
    </>
  );
}

function TierListTitle({
  kind,
  title,
  idPrefix,
  onChange,
}: {
  kind: TierListKind;
  title: string;
  idPrefix: string;
  onChange: (next: string) => void;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const colors = useThemeColors();
  if (kind !== "custom") {
    return <Text style={styles.headerTitle}>{title}</Text>;
  }
  return (
    <Input
      value={title}
      onChangeText={onChange}
      placeholder={t("テーマ名（例: 歴代で好きなアニメ）")}
      maxLength={TITLE_MAX_LENGTH}
      testID={`${idPrefix}-title`}
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        padding: 12,
        fontSize: 16,
        color: colors.text,
      }}
    />
  );
}

function TierListActions({
  idPrefix,
  isSharing,
  shareDisabled,
  saveState,
  isDirty,
  onShare,
}: {
  idPrefix: string;
  isSharing: boolean;
  shareDisabled: boolean;
  saveState: TierListSave;
  isDirty: boolean;
  onShare: () => void;
}) {
  const { t } = useTranslation();
  const styles = useTierListStyles();
  const { saveDisabled } = saveState;
  return (
    <View style={styles.headerActions}>
      <TouchableOpacity
        style={[styles.shareButton, shareDisabled && styles.saveButtonDisabled]}
        onPress={onShare}
        disabled={shareDisabled}
        accessibilityRole="button"
        accessibilityLabel={t("tier 表を共有")}
        accessibilityState={{ disabled: shareDisabled }}
        testID={`${idPrefix}-share`}
      >
        {isSharing ? (
          <ActivityIndicator size="small" color="#ffffff" />
        ) : (
          <Text style={styles.saveButtonText}>{t("共有")}</Text>
        )}
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.saveButton, saveDisabled && styles.saveButtonDisabled]}
        onPress={saveState.handleSave}
        disabled={saveDisabled}
        accessibilityRole="button"
        accessibilityLabel={t("tier 表を保存")}
        accessibilityState={{ disabled: saveDisabled }}
        testID={`${idPrefix}-save`}
      >
        {saveState.isPending ? (
          <ActivityIndicator size="small" color="#ffffff" />
        ) : (
          <Text style={styles.saveButtonText}>
            {isDirty ? t("保存") : t("保存済み")}
          </Text>
        )}
      </TouchableOpacity>
      {saveState.isError && (
        <Text style={styles.centeredText}>{t("保存に失敗しました")}</Text>
      )}
    </View>
  );
}
