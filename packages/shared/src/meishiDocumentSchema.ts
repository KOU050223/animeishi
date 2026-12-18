import { z } from "zod";
import {
  MEISHI_CARD_ID_MAX_LENGTH,
  MEISHI_CARD_NAME_MAX_LENGTH,
  MEISHI_DOCUMENT_MAX_BYTES,
  MEISHI_MAX_ELEMENTS,
} from "./limits";
import type { MeishiDocument } from "./meishiDocument";
import { MEISHI_CUSTOM_FONT_DEFINITIONS, type MeishiFontFamily } from "./meishiFonts";

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const IMAGE_URI_PATTERN = /^https?:\/\//i;
const CARD_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

const hexColorSchema = z.string().regex(HEX_COLOR_PATTERN, "Invalid hex color");

const transformSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  width: z.number().finite().gt(0).max(1),
  height: z.number().finite().gt(0).max(1),
  rotation: z.number().finite().min(0).max(360),
});

const MEISHI_FONT_FAMILIES = ["system", ...MEISHI_CUSTOM_FONT_DEFINITIONS.map((def) => def.id)] as [
  MeishiFontFamily,
  ...MeishiFontFamily[],
];

const fontWeightSchema = z.enum(["normal", "bold", "black"]);
const fontStyleSchema = z.enum(["normal", "italic"]);
const fontFamilySchema = z.enum(MEISHI_FONT_FAMILIES);

const backgroundStyleSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("solid"),
    color: hexColorSchema,
  }),
  z.object({
    kind: z.literal("gradient"),
    from: hexColorSchema,
    to: hexColorSchema,
    angle: z.number().finite().min(0).max(360).optional(),
  }),
  z.object({
    kind: z.literal("pattern"),
    base: hexColorSchema,
    accent: hexColorSchema,
    pattern: z.enum(["dots", "stripes", "grid"]),
  }),
]);

const elementIdSchema = z.string().min(1).max(64);

const textElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("text"),
  transform: transformSchema,
  text: z.string().max(1000),
  source: z.enum(["custom", "username", "bio", "favoriteQuote"]),
  fontSize: z.number().finite().min(8).max(200),
  fontFamily: fontFamilySchema,
  fontWeight: fontWeightSchema,
  fontStyle: fontStyleSchema,
  color: hexColorSchema,
  align: z.enum(["left", "center", "right"]),
});

const imageUriSchema = z
  .string()
  .max(2048)
  .refine((value) => value === "" || IMAGE_URI_PATTERN.test(value), "Invalid image URI");

const imageElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("image"),
  transform: transformSchema,
  uri: imageUriSchema,
  source: z.enum(["avatar", "upload", "anime"]),
  shape: z.enum(["rect", "circle", "rounded"]),
  objectFit: z.enum(["cover", "contain"]),
  focus: z
    .object({
      x: z.number().finite().min(0).max(1),
      y: z.number().finite().min(0).max(1),
    })
    .optional(),
});

const shapeElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("shape"),
  transform: transformSchema,
  shape: z.enum(["rectangle", "circle"]),
  fill: hexColorSchema,
  stroke: hexColorSchema,
  strokeWidth: z.number().finite().min(0).max(20),
  cornerRadius: z.number().finite().min(0).max(60),
});

const qrElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("qr"),
  transform: transformSchema,
  source: z.enum(["profile", "custom"]),
  data: z.string().max(1000),
  fgColor: hexColorSchema,
  bgColor: hexColorSchema,
});

const animeCollageElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("animeCollage"),
  transform: transformSchema,
  cols: z.number().int().min(1).max(6),
  rows: z.number().int().min(1).max(6),
  sortBy: z.enum(["recent", "popular"]),
  limit: z.number().int().min(1).max(36),
  gap: z.number().finite().min(0).max(0.2),
  listSource: z.enum(["watchHistory", "favorites"]).optional(),
  state: z
    .enum(["all", "WATCHING", "WATCHED", "ON_HOLD", "STOP_WATCHING", "WANNA_WATCH"])
    .optional(),
});

const animeCountBadgeElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("animeCountBadge"),
  transform: transformSchema,
  metric: z.enum(["watched", "favorites"]),
  prefix: z.string().max(100),
  suffix: z.string().max(100),
  fontSize: z.number().finite().min(8).max(80),
  fontWeight: fontWeightSchema,
  fontFamily: fontFamilySchema,
  color: hexColorSchema,
  bgColor: hexColorSchema,
});

const achievementBadgeElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("achievementBadge"),
  transform: transformSchema,
  kind: z.enum(["watch_count", "record_streak", "season_completion"]),
  fontSize: z.number().finite().min(8).max(80),
  fontWeight: fontWeightSchema,
  fontFamily: fontFamilySchema,
  color: hexColorSchema,
  bgColor: hexColorSchema,
});

const analysisBadgeElementSchema = z.object({
  id: elementIdSchema,
  type: z.literal("analysisBadge"),
  transform: transformSchema,
  content: z.enum(["epithetAndGenres", "epithet", "genres"]),
  fontSize: z.number().finite().min(8).max(80),
  fontWeight: fontWeightSchema,
  fontFamily: fontFamilySchema,
  color: hexColorSchema,
  bgColor: hexColorSchema,
});

const meishiElementSchema = z.discriminatedUnion("type", [
  textElementSchema,
  imageElementSchema,
  shapeElementSchema,
  qrElementSchema,
  animeCollageElementSchema,
  animeCountBadgeElementSchema,
  achievementBadgeElementSchema,
  analysisBadgeElementSchema,
]);

export function meishiDocumentByteLength(document: MeishiDocument): number {
  return new TextEncoder().encode(JSON.stringify(document)).byteLength;
}

export const meishiDocumentSchema = z
  .object({
    version: z.literal(1),
    canvas: z.object({
      aspectRatio: z.number().finite().min(0.5).max(3),
      background: backgroundStyleSchema,
    }),
    elements: z.array(meishiElementSchema).max(MEISHI_MAX_ELEMENTS),
  })
  .refine((doc) => meishiDocumentByteLength(doc) <= MEISHI_DOCUMENT_MAX_BYTES, {
    error: "Meishi document exceeds 32KB limit",
    params: { code: "meishi_document_too_large" },
  }) satisfies z.ZodType<MeishiDocument>;

export const meishiCardIdSchema = z
  .string()
  .min(1, "Meishi card ID is required")
  .max(MEISHI_CARD_ID_MAX_LENGTH, "Meishi card ID is too long")
  .regex(CARD_ID_PATTERN, "Invalid meishi card ID");

export const meishiCardNameSchema = z
  .string()
  .trim()
  .min(1, "Meishi card name is required")
  .max(MEISHI_CARD_NAME_MAX_LENGTH, "Meishi card name is too long");
