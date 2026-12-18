import type {
  AchievementBadgeElement,
  AnalysisBadgeContent,
  AnalysisBadgeElement,
  AnimeCollageElement,
  AnimeCountBadgeElement,
  BackgroundStyle,
  CollageStateFilter,
  ImageElement,
  MeishiDocument,
  MeishiElement,
  MeishiElementType,
  MeishiFontFamily,
  MeishiTransform,
  QrElement,
  ShapeElement,
  TextElement,
  TextSource,
} from "@animeishi/shared";

export type {
  AchievementBadgeElement,
  AnalysisBadgeContent,
  AnalysisBadgeElement,
  AnimeCollageElement,
  AnimeCountBadgeElement,
  BackgroundStyle,
  CollageStateFilter,
  ImageElement,
  MeishiDocument,
  MeishiElement,
  MeishiElementType,
  QrElement,
  ShapeElement,
  TextElement,
  TextSource,
};

export type Transform = MeishiTransform;
export type FontFamily = MeishiFontFamily;

type MeishiElementPatchFor<E> = {
  [K in keyof E]?: E[K] | undefined;
};
export type MeishiElementPatch = MeishiElement extends infer E
  ? E extends MeishiElement
    ? MeishiElementPatchFor<E>
    : never
  : never;

export type MeishiCardData = {
  id: string;
  name: string;
  document: MeishiDocument;
  createdAtMs: number;
  updatedAtMs: number;
  /** 最後にサーバと合わせた revision。未同期（同期前・新規作成未送信）は undefined。 */
  revision?: number | undefined;
  /** 端末での変更がまだサーバへ届いていない印。 */
  pendingSync?: boolean | undefined;
};

export type MeishiLibrary = {
  version: 1;
  cards: MeishiCardData[];
  defaultCardId: string | null;
  /** サーバへの削除がまだ届いていない名刺 ID。 */
  pendingDeletes?: string[] | undefined;
  /** 既定の名刺の変更がまだサーバへ届いていない印。 */
  pendingDefaultSync?: boolean | undefined;
  /** 初回同期で 20 枚上限を超えてアップロードできなかった名刺がある印。 */
  limitExceededOnSync?: boolean | undefined;
  /** 初回同期でサーバに既定の名刺が無く、この端末の既定を送ったため公開スナップショットの撮り直しが必要。 */
  pendingSnapshotRepublish?: boolean | undefined;
};

type AnimeCollageLists = {
  watchHistory: string[];
  favorites: string[];
  byState: Partial<Record<Exclude<CollageStateFilter, "all">, string[]>>;
};

type AchievementBadgeDatum = {
  id: string;
  kind: string;
  threshold: number | null;
  earned: boolean;
};

export type MeishiRenderContext = {
  profile: {
    username?: string | null | undefined;
    bio?: string | null | undefined;
    favoriteQuote?: string | null | undefined;
    profileImageUrl?: string | null | undefined;
    profileUrl?: string | null | undefined;
  };
  hideUnsetFields?: boolean;
  animeCollageImages?: string[];
  animeLists?: AnimeCollageLists;
  watchedCount?: number;
  favoritesCount?: number;
  achievements?: AchievementBadgeDatum[] | undefined;
  /** 未取得は undefined、分析をまだしていなければ null。 */
  analysis?: MeishiAnalysisDatum | null | undefined;
};

export type MeishiAnalysisDatum = {
  epithet: string | null;
  recommendedGenres: string[];
};
