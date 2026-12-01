import type { SavedTierListResponse } from "@/lib/queries/tierLists";
import {
  assignItem,
  parseTiersJson,
  pruneAssignment,
  sameBoard,
  toAssignment,
  toSaveItems,
  type BoardSnapshot,
} from "./board";
import { DEFAULT_TIERS, MAX_TIER_COUNT, MIN_TIER_COUNT } from "./defaults";
import { renameTier } from "./label";
import type { TierAssignment, TierItem, TierRow } from "./types";

/**
 * tier 表エディタの状態（issue #885）。
 * サーバーの版（base）と編集中の版（draft）を分けて持ち、未保存かどうかは
 * 2 つの比較から導出する。season / character / custom の 3 種類で共通。
 */

export type EditorBoard = {
  title: string;
  description: string;
  isPublic: boolean;
  tiers: TierRow[];
  assignment: TierAssignment;
  /** ＋の検索シートから手動で足したアイテム（issue #168）。保存対象は配置済みの分だけ。 */
  addedItems: TierItem[];
};

export type BoardEditorState = {
  /** base / draft がどのスコープの盤面か。undefined はまだ何も読み込んでいない。 */
  scopeKey: string | null | undefined;
  /** base に取り込んだサーバー応答。同一性の比較にだけ使う。 */
  source: unknown;
  /** 読み込み中・取得失敗の間は編集アクションを受け付けない。 */
  status: "loading" | "error" | "ready";
  base: EditorBoard;
  draft: EditorBoard;
  /** 未保存の編集中にサーバーの版が届き、draft がまだそれを取り込んでいない。 */
  serverAhead: boolean;
};

export type BoardEditorAction =
  | { type: "serverLoading" }
  | {
      type: "serverLoaded";
      scopeKey: string | null;
      source: unknown;
      board: EditorBoard;
      failed: boolean;
    }
  | {
      type: "assign";
      itemId: number;
      tierKey: string | null;
      beforeItemId?: number | undefined;
    }
  | { type: "addItem"; item: TierItem }
  | { type: "setTitle"; title: string }
  | { type: "setDescription"; description: string }
  | { type: "setIsPublic"; isPublic: boolean }
  | { type: "renameTier"; tierKey: string; label: string }
  | { type: "addTier" }
  | { type: "deleteTier"; tierKey: string }
  | { type: "moveTier"; tierKey: string; direction: "up" | "down" }
  | { type: "replaceDefaultTitle"; from: string; to: string }
  | {
      type: "saveSucceeded";
      /** 保存を始めた時点のスコープ。切り替わっていたら結果を捨てる。 */
      scopeKey: string | null;
      /** 保存後のスコープ（custom の新規作成で id が確定する）。 */
      savedScopeKey: string | null;
      sent: EditorBoard;
    };

export function emptyEditorBoard(title: string): EditorBoard {
  return {
    title,
    description: "",
    isPublic: false,
    tiers: DEFAULT_TIERS,
    assignment: new Map(),
    addedItems: [],
  };
}

/** サーバーの保存済み表を盤面に戻す。未作成（null / undefined）なら既定の盤面。 */
export function editorBoardFromSaved(
  saved: SavedTierListResponse | null | undefined,
  defaultTitle: string,
): EditorBoard {
  if (!saved) return emptyEditorBoard(defaultTitle);
  return {
    title: saved.title,
    description: saved.description ?? "",
    isPublic: saved.isPublic,
    tiers: parseTiersJson(saved.tiersJson) ?? DEFAULT_TIERS,
    assignment: toAssignment(
      saved.items.map((i) => ({
        itemId: i.kind === "work" ? i.annictWorkId : i.annictCharacterId,
        tierKey: i.tierKey,
      })),
    ),
    addedItems: [],
  };
}

export function initialBoardEditorState(board: EditorBoard): BoardEditorState {
  return {
    scopeKey: undefined,
    source: undefined,
    status: "loading",
    base: board,
    draft: board,
    serverAhead: false,
  };
}

function toSnapshot(board: EditorBoard): BoardSnapshot {
  return {
    title: board.title,
    description: board.description,
    isPublic: board.isPublic,
    tiers: board.tiers,
    items: toSaveItems(board.assignment, board.tiers),
  };
}

function unplacedAddedIds(board: EditorBoard): number[] {
  return board.addedItems
    .filter((item) => !board.assignment.has(item.id))
    .map((item) => item.id);
}

function sameEditorBoard(a: EditorBoard, b: EditorBoard): boolean {
  if (!sameBoard(toSnapshot(a), toSnapshot(b))) return false;
  // 追加しただけで未配置の作品は保存されず離れると消えるため、未保存の変更として扱う。
  const x = unplacedAddedIds(a);
  const y = unplacedAddedIds(b);
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

export function isBoardDirty(state: BoardEditorState): boolean {
  return !sameEditorBoard(state.base, state.draft);
}

/** 保存に載らなかった（未配置の）追加分を落とす。 */
function keepPlacedAdded(
  board: EditorBoard,
  placed: TierAssignment,
): EditorBoard {
  const addedItems = board.addedItems.filter((item) => placed.has(item.id));
  return addedItems.length === board.addedItems.length
    ? board
    : { ...board, addedItems };
}

export function boardEditorReducer(
  state: BoardEditorState,
  action: BoardEditorAction,
): BoardEditorState {
  switch (action.type) {
    case "serverLoading":
      return state.status === "loading"
        ? state
        : { ...state, status: "loading" };
    case "serverLoaded": {
      const status = action.failed ? "error" : "ready";
      if (action.scopeKey !== state.scopeKey) {
        return {
          scopeKey: action.scopeKey,
          source: action.source,
          status,
          base: action.board,
          draft: action.board,
          serverAhead: false,
        };
      }
      if (action.source === state.source) {
        return state.status === status ? state : { ...state, status };
      }
      if (isBoardDirty(state)) {
        return {
          ...state,
          source: action.source,
          status,
          base: action.board,
          serverAhead: true,
        };
      }
      return {
        ...state,
        source: action.source,
        status,
        base: action.board,
        // 追加して配置済みの作品はサーバーの items に載るまで表示メタの供給元になる。
        draft: { ...action.board, addedItems: state.draft.addedItems },
        serverAhead: false,
      };
    }
    case "saveSucceeded": {
      if (action.scopeKey !== state.scopeKey) return state;
      const sent = keepPlacedAdded(action.sent, action.sent.assignment);
      // 保存中に進んだ編集は draft に残り、base（送った盤面）との差で未保存になる。
      const draft = keepPlacedAdded(state.draft, sent.assignment);
      return {
        ...state,
        scopeKey: action.savedScopeKey,
        base: { ...sent, addedItems: [] },
        draft,
        // 編集中に届いていたサーバーの版は、source を忘れて次の serverLoaded で
        // 取り込み直す（未保存の編集が残っていれば base だけが更新される）。
        source: state.serverAhead ? undefined : state.source,
        serverAhead: false,
      };
    }
    case "replaceDefaultTitle": {
      const retitle = (board: EditorBoard) =>
        board.title === action.from ? { ...board, title: action.to } : board;
      const base = retitle(state.base);
      const draft = retitle(state.draft);
      return base === state.base && draft === state.draft
        ? state
        : { ...state, base, draft };
    }
    case "assign":
    case "addItem":
    case "setTitle":
    case "setDescription":
    case "setIsPublic":
    case "renameTier":
    case "addTier":
    case "deleteTier":
    case "moveTier": {
      if (state.status !== "ready") return state;
      const draft = applyEdit(state.draft, action);
      return draft === state.draft ? state : { ...state, draft };
    }
  }
}

type EditAction = Extract<
  BoardEditorAction,
  {
    type:
      | "assign"
      | "addItem"
      | "setTitle"
      | "setDescription"
      | "setIsPublic"
      | "renameTier"
      | "addTier"
      | "deleteTier"
      | "moveTier";
  }
>;

function nextTierKey(tiers: TierRow[]): string {
  const keys = new Set(tiers.map((tier) => tier.key));
  for (let n = 0; ; n += 1) {
    const key = String(n);
    if (!keys.has(key)) return key;
  }
}

function addedTierRow(tiers: TierRow[]): TierRow {
  const key = nextTierKey(tiers);
  const index = tiers.length;
  const template = DEFAULT_TIERS[index % DEFAULT_TIERS.length] ?? {
    key,
    label: "S",
    color: "#ff0000",
  };
  const label =
    index < DEFAULT_TIERS.length
      ? template.label
      : String.fromCharCode("E".charCodeAt(0) + index - DEFAULT_TIERS.length);
  return { key, label, color: template.color };
}

function applyEdit(draft: EditorBoard, action: EditAction): EditorBoard {
  switch (action.type) {
    case "assign": {
      const assignment = assignItem(
        draft.assignment,
        action.itemId,
        action.tierKey,
        action.beforeItemId,
      );
      return assignment === draft.assignment ? draft : { ...draft, assignment };
    }
    case "addItem":
      return draft.addedItems.some((item) => item.id === action.item.id)
        ? draft
        : { ...draft, addedItems: [...draft.addedItems, action.item] };
    case "setTitle":
      return { ...draft, title: action.title };
    case "setDescription":
      return { ...draft, description: action.description };
    case "setIsPublic":
      return { ...draft, isPublic: action.isPublic };
    case "renameTier": {
      const tiers = renameTier(draft.tiers, action.tierKey, action.label);
      return tiers === draft.tiers ? draft : { ...draft, tiers };
    }
    case "addTier": {
      if (draft.tiers.length >= MAX_TIER_COUNT) return draft;
      return { ...draft, tiers: [...draft.tiers, addedTierRow(draft.tiers)] };
    }
    case "deleteTier": {
      if (draft.tiers.length <= MIN_TIER_COUNT) return draft;
      const tiers = draft.tiers.filter((tier) => tier.key !== action.tierKey);
      if (tiers.length === draft.tiers.length) return draft;
      return {
        ...draft,
        tiers,
        assignment: pruneAssignment(draft.assignment, tiers),
      };
    }
    case "moveTier": {
      const index = draft.tiers.findIndex(
        (tier) => tier.key === action.tierKey,
      );
      const target = action.direction === "up" ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= draft.tiers.length) {
        return draft;
      }
      const tiers = [...draft.tiers];
      const current = tiers[index];
      const adjacent = tiers[target];
      if (!current || !adjacent) return draft;
      tiers[index] = adjacent;
      tiers[target] = current;
      return { ...draft, tiers };
    }
  }
}
