export type MeishiTransform = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};

type MeishiFontWeight = "normal" | "bold" | "black";
type MeishiFontStyle = "normal" | "italic";
type MeishiFontFamily =
  | "system"
  | "notoSansJp"
  | "notoSerifJp"
  | "mPlusRounded"
  | "rocknRoll"
  | "shipporiMincho";

export type BackgroundStyle =
  | { kind: "solid"; color: string }
  | { kind: "gradient"; from: string; to: string; angle?: number | undefined }
  | {
      kind: "pattern";
      base: string;
      accent: string;
      pattern: "dots" | "stripes" | "grid";
    };

type MeishiTextAlign = "left" | "center" | "right";
type MeishiImageShape = "rect" | "circle" | "rounded";
type MeishiImageObjectFit = "cover" | "contain";
type MeishiShapeKind = "rectangle" | "circle";

export type TextSource = "custom" | "username" | "bio" | "favoriteQuote";
type MeishiImageSource = "avatar" | "upload" | "anime";
type MeishiQrSource = "profile" | "custom";
type MeishiCountMetric = "watched" | "favorites";
type MeishiAchievementBadgeKind = "watch_count" | "record_streak" | "season_completion";
export type AnalysisBadgeContent = "epithetAndGenres" | "epithet" | "genres";
type MeishiCollageSort = "recent" | "popular";
type MeishiCollageListSource = "watchHistory" | "favorites";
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
  transform: MeishiTransform;
  text: string;
  source: TextSource;
  fontSize: number;
  fontFamily: MeishiFontFamily;
  fontWeight: MeishiFontWeight;
  fontStyle: MeishiFontStyle;
  color: string;
  align: MeishiTextAlign;
};

export type ImageElement = {
  id: string;
  type: "image";
  transform: MeishiTransform;
  uri: string;
  source: MeishiImageSource;
  shape: MeishiImageShape;
  objectFit: MeishiImageObjectFit;
  focus?: { x: number; y: number } | undefined;
};

export type ShapeElement = {
  id: string;
  type: "shape";
  transform: MeishiTransform;
  shape: MeishiShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
};

export type QrElement = {
  id: string;
  type: "qr";
  transform: MeishiTransform;
  source: MeishiQrSource;
  data: string;
  fgColor: string;
  bgColor: string;
};

export type AnimeCollageElement = {
  id: string;
  type: "animeCollage";
  transform: MeishiTransform;
  cols: number;
  rows: number;
  sortBy: MeishiCollageSort;
  limit: number;
  gap: number;
  listSource?: MeishiCollageListSource | undefined;
  state?: CollageStateFilter | undefined;
};

export type AnimeCountBadgeElement = {
  id: string;
  type: "animeCountBadge";
  transform: MeishiTransform;
  metric: MeishiCountMetric;
  prefix: string;
  suffix: string;
  fontSize: number;
  fontWeight: MeishiFontWeight;
  fontFamily: MeishiFontFamily;
  color: string;
  bgColor: string;
};

export type AchievementBadgeElement = {
  id: string;
  type: "achievementBadge";
  transform: MeishiTransform;
  kind: MeishiAchievementBadgeKind;
  fontSize: number;
  fontWeight: MeishiFontWeight;
  fontFamily: MeishiFontFamily;
  color: string;
  bgColor: string;
};

export type AnalysisBadgeElement = {
  id: string;
  type: "analysisBadge";
  transform: MeishiTransform;
  content: AnalysisBadgeContent;
  fontSize: number;
  fontWeight: MeishiFontWeight;
  fontFamily: MeishiFontFamily;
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

export type MeishiDocument = {
  version: 1;
  canvas: {
    aspectRatio: number;
    background: BackgroundStyle;
  };
  elements: MeishiElement[];
};
