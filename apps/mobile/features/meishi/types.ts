export type Transform = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

type FontWeight = "normal" | "bold" | "black";
type FontStyle = "normal" | "italic";
type FontFamily =
  | "system"
  | "notoSansJp"
  | "notoSerifJp"
  | "mPlusRounded"
  | "rocknRoll"
  | "shipporiMincho";

export type BackgroundStyle =
  | { kind: "solid"; color: string }
  | { kind: "gradient"; from: string; to: string; angle?: number }
  | {
      kind: "pattern";
      base: string;
      accent: string;
      pattern: "dots" | "stripes" | "grid";
    };

type TextAlign = "left" | "center" | "right";
type ImageShape = "rect" | "circle" | "rounded";
type ImageObjectFit = "cover" | "contain";
type ShapeKind = "rectangle" | "circle";

export type TextSource = "custom" | "username" | "bio" | "favoriteQuote";
type ImageSource = "avatar" | "upload" | "anime";
type QrSource = "profile" | "custom";
type CountMetric = "watched" | "favorites";
type AchievementBadgeKind =
  | "watch_count"
  | "record_streak"
  | "season_completion";
export type AnalysisBadgeContent = "epithetAndGenres" | "epithet" | "genres";
type CollageSort = "recent" | "popular";

type CollageListSource = "watchHistory" | "favorites";
export type CollageStateFilter =
  | "all"
  | "WATCHING"
  | "WATCHED"
  | "ON_HOLD"
  | "STOP_WATCHING"
  | "WANNA_WATCH";

export type TextElement = {
  id: string;
  type: "text";
  transform: Transform;
  text: string;
  source: TextSource;
  fontSize: number;
  fontFamily: FontFamily;
  fontWeight: FontWeight;
  fontStyle: FontStyle;
  color: string;
  align: TextAlign;
};

export type ImageElement = {
  id: string;
  type: "image";
  transform: Transform;
  uri: string;
  source: ImageSource;
  shape: ImageShape;
  objectFit: ImageObjectFit;
  focus?: { x: number; y: number };
};

export type ShapeElement = {
  id: string;
  type: "shape";
  transform: Transform;
  shape: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
};

export type QrElement = {
  id: string;
  type: "qr";
  transform: Transform;
  source: QrSource;
  data: string;
  fgColor: string;
  bgColor: string;
};

export type AnimeCollageElement = {
  id: string;
  type: "animeCollage";
  transform: Transform;
  cols: number;
  rows: number;
  sortBy: CollageSort;
  limit: number;
  gap: number;
  listSource?: CollageListSource;
  state?: CollageStateFilter;
};

export type AnimeCountBadgeElement = {
  id: string;
  type: "animeCountBadge";
  transform: Transform;
  metric: CountMetric;
  prefix: string;
  suffix: string;
  fontSize: number;
  fontWeight: FontWeight;
  fontFamily: FontFamily;
  color: string;
  bgColor: string;
};

export type AchievementBadgeElement = {
  id: string;
  type: "achievementBadge";
  transform: Transform;
  kind: AchievementBadgeKind;
  fontSize: number;
  fontWeight: FontWeight;
  fontFamily: FontFamily;
  color: string;
  bgColor: string;
};

export type AnalysisBadgeElement = {
  id: string;
  type: "analysisBadge";
  transform: Transform;
  content: AnalysisBadgeContent;
  fontSize: number;
  fontWeight: FontWeight;
  fontFamily: FontFamily;
  color: string;
  bgColor: string;
};

export type MeishiElement =
  | TextElement
  | ImageElement
  | ShapeElement
  | QrElement
  | AnimeCollageElement
  | AnimeCountBadgeElement
  | AchievementBadgeElement
  | AnalysisBadgeElement;

export type MeishiElementType = MeishiElement["type"];

type MeishiElementPatchFor<E> = {
  [K in keyof E]?: E[K] | undefined;
};
export type MeishiElementPatch = MeishiElement extends infer E
  ? E extends MeishiElement
    ? MeishiElementPatchFor<E>
    : never
  : never;

export type MeishiDocument = {
  version: 1;
  canvas: {
    aspectRatio: number;
    background: BackgroundStyle;
  };
  elements: MeishiElement[];
};

export type MeishiCardData = {
  id: string;
  name: string;
  document: MeishiDocument;
  createdAtMs: number;
  updatedAtMs: number;
};

export type MeishiLibrary = {
  version: 1;
  cards: MeishiCardData[];
  defaultCardId: string | null;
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
