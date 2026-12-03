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
import { SafeAreaView } from "@/components/ui/SafeAreaView";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { webUrl } from "@/lib/webUrl";
import { alert, confirm } from "@/lib/dialog";
import { trackEvent } from "@/lib/events";
import { haptics } from "@/lib/haptics";
import { useWorkCatalogAccess } from "@/features/annict";
import { AnnictSoftGate } from "@/features/annict/components/AnnictSoftGate";
import { BackButton, Input } from "@/components/ui";
import { SeasonFilter } from "@/features/works/components/SeasonFilter";
import {
  adjacentSeasonParams,
  currentSeason,
  parseSeasonParam,
  toSeasonParam,
  type SeasonKey,
} from "@/components/anime-list/animeListUtils";
import { TierBoard } from "@/features/tier-lists/components/TierBoard";
import { useOpenWorkDetail } from "@/features/works/workDetailContext";
import {
  TierBoardSnapshot,
  type SnapshotItem,
} from "@/features/tier-lists/components/TierBoardSnapshot";
import { TierListMetaFields } from "@/features/tier-lists/components/TierListMetaFields";
import { useTierListStyles } from "@/features/tier-lists/components/tierListStyles";
import { useThemeColors } from "@/lib/theme";
import { mergeBoardItems, toSaveItems } from "@/features/tier-lists/board";
import {
  boardEditorReducer,
  editorBoardFromSaved,
  emptyEditorBoard,
  initialBoardEditorState,
  isBoardDirty,
  type BoardEditorAction,
  type EditorBoard,
} from "@/features/tier-lists/boardEditor";
import {
  defaultCharacterTierListTitle,
  defaultTierListTitle,
} from "@/features/tier-lists/defaults";
import {
  buildTierListShareUrl,
  captureTierListImageFile,
  presentTierShareOptions,
  shareTierListImage,
  useTierUrlShare,
} from "@/features/tier-lists/share";
// jest が "@/features/tier-lists/share" をモックするため、フロー本体は
// バレル経由ではなくサブモジュールから直接 import する。
import {
  shareTierListViaUrl,
  withRenderedTierSnapshot,
} from "@/features/tier-lists/share/flow";
import type { TierItem } from "@/features/tier-lists/types";
import type { TranslationKey } from "@/lib/i18n/keys";
import type { TierListKind } from "@/features/tier-lists/useMergedTierLists";
import type { TierListScope } from "@/lib/queries/tierLists";
import { useSeasonWorks } from "@/features/tier-lists/useSeasonWorks";
import { useWorkCharacters } from "@/features/tier-lists/useWorkCharacters";
import { useWorksLookup } from "@/features/tier-lists/useWorksLookup";
import { usePrefetchSeasonWorks } from "@/features/works/useAnimeList";
import {
  useSavedTierList,
  useSaveTierList,
  useShareTierList,
} from "@/features/tier-lists/useTierList";

/** API のタイトル上限（tierListCreateSchema.max(50)）と揃える。 */
const TITLE_MAX_LENGTH = 50;

/** workIds パラメータ（カンマ区切り文字列）を正の整数 ID 配列に直す。 */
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

// kind ごとに変わる文言と計測の識別子。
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

/**
 * kind ごとのスコープと対象を確定する。
 * - season: ?season= で保存済みのシーズンを直接開ける。無指定・不正値は今期。
 * - character: 対象作品は遷移パラメータで確定する。
 * - custom: 新規作成の最初の保存（POST）で id が確定する。以降の保存は
 *   PUT に切り替わるよう、確定した id を画面状態として持つ。
 */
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
    // testID の prefix は旧画面のものを踏襲する（E2E が参照するため）。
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
    // 保存対象を一意に決めるスコープ。custom の新規（id 未確定）は null で
    // 保存済み表のクエリを無効化する。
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

// 候補（kind ごとの「何を並べるか」）。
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
  // custom の #349 からの引き継ぎ作品。編集（id 指定）では既に保存 items に
  // 入っているので、新規作成時だけ初期トレイに並べる。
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

  // 前後シーズンを先読みしてシーズン切り替え直後の待ちを消す（issue #173）。
  usePrefetchSeasonWorks(
    adjacentSeasonParams(target.year, target.seasonKey),
    kind === "season" && access.canBrowseWorks && !seasonWorks.isLoading,
  );

  // 候補の読み込み状態を kind ごとに畳み込む。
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

/**
 * 盤面の編集状態。サーバーの版（保存済み表）を reducer に取り込み続ける。
 */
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
  // 保存は確認ダイアログや共有メニューを挟むため、ボタンを押した時点ではなく
  // 承認・実行の時点の盤面を送る。コールバックが掴んだ editor.draft を使うと、
  // その間の編集やサーバー版への追従を古い盤面で上書きしてしまう。
  const latestDraftRef = useRef(editor.draft);
  useEffect(() => {
    latestDraftRef.current = editor.draft;
  });

  // effect での同期 dispatch を避けるためレンダー中に調整する。
  // scope はレンダーごとに新しいオブジェクトになるため、参照ではなく
  // シリアライズした値で変化を判定する。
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

  // character: 作品タイトルが遅れて届いた場合、既定タイトルだけを差し替える
  // （保存済みタイトルやユーザーが付けた名前は上書きしない）。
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

/**
 * 盤面に並べるアイテム集合。
 * - season   : シーズン候補（works）+ 保存済みのシーズン外作品 + 手動追加。
 *   保存済み items のうちシーズン外の作品は works だけではメタを引けず
 *   「配置済みなのに描画されない」状態になるため補完する。
 * - character: 作品のキャスト名簿そのまま。
 * - custom   : 保存済み items + 初期引き継ぎ作品 + 手動追加。
 * TierBoard の items prop（内部のジェスチャ依存チェーン）に渡すため参照を固定する。
 */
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
    if (kind === "character") return characters;
    if (kind === "custom")
      return mergeBoardItems(savedBoardItems, lookupWorks, addedItems);
    return mergeBoardItems(seasonWorks, savedBoardItems, addedItems);
  }, [kind, characters, savedBoardItems, lookupWorks, addedItems, seasonWorks]);
}

// 保存入力を組み立てる。ボード層の汎用 itemId を kind ごとの
// フィールド名（annictWorkId / annictCharacterId）に写す。
// id があれば PUT /:id、無ければ kind + スコープ値で POST。
// listId をそのままフォールバックに使うと、シーズン切替後に
// 前スコープの表へ PUT してしまう。season / character の既存表は
// スコープクエリの saved だけが正しい id の出どころで、listId を
// 使うのは POST で id が確定する custom だけに限る。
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

/** 保存の可否と実行。保存応答の id でスコープを確定させる。 */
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

  // 詳細取得の完了前に保存すると空の盤面で全置換し、既存の配置が消える。
  // custom の id 指定で保存済みが無い（削除済み等）場合も同じく弾く。
  const savedMissing =
    kind === "custom" && listId !== null && !isSavedLoading && !saved;
  // 読み込み・取得失敗・タイトル未入力など、保存も共有もできない状態。
  const notSavable =
    isSavedLoading ||
    isSavedError ||
    savedMissing ||
    (kind === "custom" && title.trim().length === 0);
  const saveDisabled = !isDirty || save.isPending || notSavable;

  // 送った盤面が新しい base になる。custom の新規作成は POST で id が決まる。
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
    // ボタン無効化とは別に中側でも弾く（読み込み完了を待たずに
    // 空の盤面で全置換されるのを防ぐ）。
    if (saveDisabled) return;
    const doSave = () => {
      const sent = board.latestDraftRef.current;
      save.mutate(buildSaveInput(target, saved?.id, sent), {
        onSuccess: (data) => {
          haptics.success();
          applySaved(sent, data);
        },
      });
    };
    // ＋で追加したがどの tier にも配置していない作品は保存対象にならず、
    // 画面を離れると消える。「保存したのに消えた」を防ぐため一度だけ確認する。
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

  // 共有は「見えている盤面そのもの」を渡したいので、未保存変更があっても
  // 確認ダイアログではなく先に保存してから共有フローへ進む。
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

/**
 * 共有（URL / 画像）。web では共有モーダル（コピー / X 共有 / 画像）、
 * native では OS 共有シート。どちらも盤面を保存してから共有する。
 */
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
  // 画像エクスポート用。共有時だけ画面外にスナップショットを描画し、
  // キャプチャ後に null で取り除く。
  const [snapshotItems, setSnapshotItems] = useState<SnapshotItem[] | null>(
    null,
  );
  const snapshotRef = useRef<ViewInstance>(null);
  // 画像共有時に TierBoardSnapshot が全画像の読み込み（成功・失敗問わず）を
  // 終えた合図を受け取る。resolve はレンダー内の onReady から呼ぶので
  // ref 経由で promise に逃がす。
  const snapshotReadyRef = useRef<(() => void) | null>(null);

  // 盤面を保存し、保存結果をスナップショットに描画させてから run を実行する。
  // try/finally は React Compiler が最適化できないため features/tier-lists/share/flow.ts に置く。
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

  // web 共有モーダル用: PNG 化した画像 File を生成して返す。
  // 共有・ダウンロードへの受け渡しはモーダル側の別ボタンが行う
  // （生成待ちの後に navigator.share を呼ぶとユーザー操作期限で失敗するため）。
  const generateImageFile = () => {
    // web 共有モーダルの「画像を生成する」押下を計測する（issue #214）。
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
    // 共有画像は撮影時点のスキームに合わせる（盤面と同じ見た目の画像にする）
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
    // 共有ボタンの押下と、続く選択肢の方式（issue #214）を計測する。
    trackEvent("tier_share_open");
    presentTierShareOptions({
      dialogTitle: t("Tier 表を共有"),
      urlLabel: t("URL を共有"),
      imageLabel: t("画像で共有"),
      cancelLabel: t("キャンセル"),
      // 方式の計測は選択肢を実際に提示する側（options.native.ts / Web は
      // モーダル内の各ボタン）で行う。ここで送ると Web でモーダルを
      // 開いただけなのに method:url が記録されてしまう。
      // eslint-disable-next-line no-void -- コールバックは同期シグネチャ、処理は非同期
      onShareUrl: () => void handleShareUrl(),
      // eslint-disable-next-line no-void -- コールバックは同期シグネチャ、処理は非同期
      onShareImage: () => void handleShareImage(),
    });
  };

  // 画像共有用のスナップショット。画面外に置いて常時非表示にし、
  // 共有実行の瞬間だけ描画 → キャプチャ → 破棄する。
  // 中身は保存済みデータ（savedData.items）なので、共有リンク先と
  // 同じ内容が画像になる。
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

/**
 * tier 表の編集画面（issue #724 で season / character / custom の 3 画面を
 * 1 つに統合）。kind ごとの違いは「候補の出し方」と保存スコープだけ:
 * - season   : そのシーズンの作品 − 配置済み（未分類トレイ）。シーズン切替あり。
 * - character: その作品のキャスト − 配置済み（未分類トレイ）。対象作品は固定。
 * - custom   : 検索して足す。未配置のまま閉じると消える（従来の挙動）。
 *
 * ルートパラメータ:
 * - `kind`      : season / character / custom（既定 season）。
 * - `season`    : season 用。保存済みのシーズンを直接開くときに渡す。
 * - `workId` / `workTitle`: character 用。対象作品（遷移元で確定）。
 * - `id`        : custom 用。既存の表を開く。無ければ新規作成。
 * - `workIds`   : custom 新規時の初期作品（issue #349 の引き継ぎ入口）。
 */
export function TierListScreen({ params }: { params: TierListScreenParams }) {
  const { t } = useTranslation();
  const router = useRouter();
  const styles = useTierListStyles();
  const colors = useThemeColors();
  const target = useTierListTarget(params);
  const { kind, idPrefix } = target;
  const candidates = useTierListCandidates(target, params.workIds);

  // 作品タイトルは「遷移パラメータ > API 応答」の順で使う（character）。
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
      // 保存はドロップごとではなく明示操作なので、未保存のまま離れると
      // 並べ替えが丸ごと消える。破棄する前に一度だけ確認する。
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

  // 戻る導線は盤面・ローディング・ソフトゲートの全分岐に必要なので切り出す
  // （どの状態でも画面に閉じ込められないようにするため）。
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
    // 候補の取得は本人の Annict トークンか共用トークンが要る（issue #561）。
    // どちらも無いと盤面自体が空になるため、連携誘導を最優先で出す。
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

  // 読み込み中・取得失敗の間の編集は reducer が捨てる。
  // 共有・保存は「盤面を保存 → 応答を反映」を直列で行うため、その最中の
  // 編集はここでまとめて止める（保存する盤面と画面の盤面をずらさない）。
  const isBusy = isSharing || saveState.isPending;
  const { dispatch } = board;
  const edit = (action: BoardEditorAction) => {
    if (!isBusy) dispatch(action);
  };

  // TierBoard 内のドラッグ系コールバックの依存に入るため参照を固定する。
  const handleAssign = useCallback(
    (itemId: number, tierKey: string | null, beforeItemId?: number) => {
      if (!isBusy) dispatch({ type: "assign", itemId, tierKey, beforeItemId });
    },
    [isBusy, dispatch],
  );

  // 検索シートから選ばれた作品を未分類トレイへ追加する（season / custom）。
  // 追加だけでは保存 items に載らないため、配置までが一連の編集になる。
  const handleAddWork = (work: TierItem) => {
    if (isBusy) return;
    // 既に盤面にある作品（シーズン候補・保存済み・追加済み）は無視する。
    if (boardItems.some((w) => w.id === work.id)) return;
    // 作品の追加（issue #214）。重複・共有中の早期 return より後で送る。
    trackEvent("tier_work_add");
    dispatch({ type: "addItem", item: work });
  };

  // season: シーズンを変えると盤面を丸ごと差し替えるため、未保存の
  // 並べ替えは確認なしに消える。戻るときと同じく一度だけ確認する。
  const handleChangeSeason = (nextYear: number, nextSeasonKey: SeasonKey) => {
    const same = nextYear === target.year && nextSeasonKey === target.seasonKey;
    if (isSharing || same) return;
    // 手動追加を含む盤面は、切替先の読み込みで丸ごと差し替わる。
    confirmSeasonChange(() => target.setSeason(nextYear, nextSeasonKey));
  };

  // custom は検索結果が 0 件でも盤面に保存済みや追加分があれば出せる。
  const isCandidatesError =
    candidates.isError && (kind !== "custom" || boardItems.length === 0);

  // 共有は「盤面を保存 → トークン発行」を行う。保存済みデータ・候補一覧の
  // 読み込み中（or 取得失敗）に実行すると、初期状態や別スコープの盤面を
  // 上書き保存してしまうため、データが確定するまで共有を開始させない。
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
        // シーズン候補が 0 件でも盤面を出す。＋ボタンから手動追加できる
        // 道を残すため（issue #168）、空のときだけ別画面にはしない。
        <TierBoard
          header={boardHeader}
          // キャラ版は項目タップ・＋追加を持たない。exactOptionalPropertyTypes
          // のため undefined を渡すのではなく props 自体を省略する。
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

      {/* web のみ共有モーダル（native は null が返る） */}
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
  // 保存済み表の取得失敗。空の盤面を出すと続く保存で既存配置を
  // 消してしまうため、ボードは描画しない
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
          // 旧キャラ画面が持っていた共有/保存の役割説明（issue #606）。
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
  // タイトルはテーマ名そのもの。シーズン版の固定タイトルと違い
  // ユーザーが付けるため、保存の前提（空不可・50 文字）を
  // 入力側に置く。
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
