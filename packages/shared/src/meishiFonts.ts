export const MEISHI_FONT_PATH_PREFIX = "/fonts/";
export const MEISHI_FONT_R2_PREFIX = "fonts/";

export type MeishiFontWeight = 400 | 600 | 700;
export type MeishiFontWeightKey = "normal" | "bold" | "black";

export type MeishiFontFallbackGeneric = "sans-serif" | "serif" | "monospace";

export interface MeishiCustomFontDefinition {
  readonly id: MeishiCustomFontFamily;
  readonly label: string;
  readonly googleFontFamily: string;
  readonly googleFontsOflDir: string;
  readonly slug: string;
  readonly weights: readonly MeishiFontWeight[];
  readonly boldWeight: MeishiFontWeight;
  readonly fallbackGeneric: MeishiFontFallbackGeneric;
}

export const MEISHI_CUSTOM_FONT_DEFINITIONS = [
  {
    id: "notoSansJp",
    label: "Noto Sans JP",
    googleFontFamily: "Noto Sans JP",
    googleFontsOflDir: "notosansjp",
    slug: "noto-sans-jp",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "notoSerifJp",
    label: "Noto Serif JP",
    googleFontFamily: "Noto Serif JP",
    googleFontsOflDir: "notoserifjp",
    slug: "noto-serif-jp",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "serif",
  },
  {
    id: "mPlusRounded",
    label: "M PLUS Rounded 1c",
    googleFontFamily: "M PLUS Rounded 1c",
    googleFontsOflDir: "roundedmplus1c",
    slug: "m-plus-rounded-1c",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "rocknRoll",
    label: "RocknRoll One",
    googleFontFamily: "RocknRoll One",
    googleFontsOflDir: "rocknrollone",
    slug: "rocknroll-one",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "shipporiMincho",
    label: "Shippori Mincho",
    googleFontFamily: "Shippori Mincho",
    googleFontsOflDir: "shipporimincho",
    slug: "shippori-mincho",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "serif",
  },
  {
    id: "zenMaruGothic",
    label: "Zen Maru Gothic",
    googleFontFamily: "Zen Maru Gothic",
    googleFontsOflDir: "zenmarugothic",
    slug: "zen-maru-gothic",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "zenKakuGothicNew",
    label: "Zen Kaku Gothic New",
    googleFontFamily: "Zen Kaku Gothic New",
    googleFontsOflDir: "zenkakugothicnew",
    slug: "zen-kaku-gothic-new",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "kaiseiDecol",
    label: "Kaisei Decol",
    googleFontFamily: "Kaisei Decol",
    googleFontsOflDir: "kaiseidecol",
    slug: "kaisei-decol",
    weights: [400, 700],
    boldWeight: 700,
    fallbackGeneric: "serif",
  },
  {
    id: "delaGothicOne",
    label: "Dela Gothic One",
    googleFontFamily: "Dela Gothic One",
    googleFontsOflDir: "delagothicone",
    slug: "dela-gothic-one",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "mochiyPopOne",
    label: "Mochiy Pop One",
    googleFontFamily: "Mochiy Pop One",
    googleFontsOflDir: "mochiypopone",
    slug: "mochiy-pop-one",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "dotGothic16",
    label: "DotGothic16",
    googleFontFamily: "DotGothic16",
    googleFontsOflDir: "dotgothic16",
    slug: "dot-gothic-16",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "monospace",
  },
  {
    id: "kleeOne",
    label: "Klee One",
    googleFontFamily: "Klee One",
    googleFontsOflDir: "kleeone",
    slug: "klee-one",
    weights: [400, 600],
    boldWeight: 600,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "yuseiMagic",
    label: "Yusei Magic",
    googleFontFamily: "Yusei Magic",
    googleFontsOflDir: "yuseimagic",
    slug: "yusei-magic",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "sans-serif",
  },
  {
    id: "hachiMaruPop",
    label: "Hachi Maru Pop",
    googleFontFamily: "Hachi Maru Pop",
    googleFontsOflDir: "hachimarupop",
    slug: "hachi-maru-pop",
    weights: [400],
    boldWeight: 400,
    fallbackGeneric: "sans-serif",
  },
] as const;

export type MeishiCustomFontFamily = (typeof MEISHI_CUSTOM_FONT_DEFINITIONS)[number]["id"];

export type MeishiFontFamily = "system" | MeishiCustomFontFamily;

const FONT_DEF_MAP = new Map<MeishiCustomFontFamily, MeishiCustomFontDefinition>(
  MEISHI_CUSTOM_FONT_DEFINITIONS.map((def) => [def.id, def]),
);

export function isMeishiCustomFontFamily(family: string): family is MeishiCustomFontFamily {
  return FONT_DEF_MAP.has(family as MeishiCustomFontFamily);
}

export function getMeishiFontDefinition(
  family: MeishiCustomFontFamily,
): MeishiCustomFontDefinition {
  const def = FONT_DEF_MAP.get(family);
  if (!def) {
    throw new Error(`Unknown meishi font family: ${family}`);
  }
  return def;
}

export function resolveMeishiFontWeight(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeightKey,
): MeishiFontWeight {
  if (weight === "normal") return 400;
  return getMeishiFontDefinition(family).boldWeight;
}

export function meishiFontFileName(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): string {
  const def = getMeishiFontDefinition(family);
  return `${def.slug}-${weight}.ttf`;
}

export function meishiFontLicenseFileName(family: MeishiCustomFontFamily): string {
  const def = getMeishiFontDefinition(family);
  return `${def.slug}-OFL.txt`;
}

export function meishiFontR2Key(fileName: string): string {
  return `${MEISHI_FONT_R2_PREFIX}${fileName}`;
}

export function meishiFontNativeName(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): string {
  const def = getMeishiFontDefinition(family);
  return `meishi-${def.slug}-${weight}`;
}

export function meishiFontApiPath(
  family: MeishiCustomFontFamily,
  weight: MeishiFontWeight,
): string {
  return `${MEISHI_FONT_PATH_PREFIX}${meishiFontFileName(family, weight)}`;
}

export function googleFontsCssUrl(
  family: MeishiCustomFontFamily,
  options?: {
    weights?: readonly MeishiFontWeight[];
    text?: string;
    display?: "swap" | "block" | "fallback" | "optional" | "auto";
  },
): string {
  const def = getMeishiFontDefinition(family);
  const weights = options?.weights ?? def.weights;
  const familyParam = def.googleFontFamily.replaceAll(" ", "+");
  const params = [`family=${familyParam}:wght@${weights.join(";")}`];
  if (options?.text) {
    params.push(`text=${encodeURIComponent(options.text)}`);
  }
  if (options?.display) {
    params.push(`display=${options.display}`);
  }
  return `https://fonts.googleapis.com/css2?${params.join("&")}`;
}

export interface AllowedMeishiFontFile {
  readonly fileName: string;
  readonly r2Key: string;
  readonly contentType: string;
}

export const ALLOWED_MEISHI_FONT_FILES: ReadonlyMap<string, AllowedMeishiFontFile> = new Map<
  string,
  AllowedMeishiFontFile
>(
  MEISHI_CUSTOM_FONT_DEFINITIONS.flatMap((def) => {
    const ttfEntries = def.weights.map((weight): [string, AllowedMeishiFontFile] => {
      const fileName = meishiFontFileName(def.id, weight);
      return [
        fileName,
        {
          fileName,
          r2Key: meishiFontR2Key(fileName),
          contentType: "font/ttf",
        },
      ];
    });
    const licenseFileName = meishiFontLicenseFileName(def.id);
    const licenseEntry: [string, AllowedMeishiFontFile] = [
      licenseFileName,
      {
        fileName: licenseFileName,
        r2Key: meishiFontR2Key(licenseFileName),
        contentType: "text/plain; charset=utf-8",
      },
    ];
    return [...ttfEntries, licenseEntry];
  }),
);
