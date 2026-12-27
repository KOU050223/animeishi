import { createRoute, z } from "@hono/zod-openapi";
import { BASIC_VISIBILITIES, SECTION_VISIBILITIES } from "../users/visibility";
import { validateHandle } from "@animeishi/shared";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";
import { requireAuth, requireAuthAllowDeleted } from "@api/middleware/auth";

const INAPPROPRIATE_PATTERNS = [/死ね|殺す|バカ|アホ/, /https?:\/\/[^\s]+/];

// zod v4 は標準チェック（min/max）の params を issue に残さないため、
// 利用者向けの理由を code で返したいルールは refine + params.code で書く
// （issue #838。mobile は code から表示文言を引く）。
const commentSchema = z
  .string()
  .trim()
  .refine((v) => v.length <= 500, {
    error: "Comment must be 500 characters or less",
    params: { code: "comment_too_long" },
  })
  .refine((v) => !INAPPROPRIATE_PATTERNS.some((p) => p.test(v)), {
    error: "Comment contains inappropriate content",
    params: { code: "inappropriate_content" },
  })
  .optional();

const RESERVED_WORDS = ["admin", "root", "test", "system", "null", "undefined"];

const usernameSchema = z
  .string()
  .trim()
  .refine((v) => v.length >= 1, {
    error: "Username is required",
    params: { code: "username_required" },
  })
  .refine((v) => v.length >= 2, {
    error: "Username must be at least 2 characters",
    params: { code: "username_too_short" },
  })
  .refine((v) => v.length <= 20, {
    error: "Username must be 20 characters or less",
    params: { code: "username_too_long" },
  })
  .refine(
    (v) => /^[a-zA-Z0-9\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF\-_ @]+$/.test(v),
    {
      error: "Username contains invalid characters",
      params: { code: "username_invalid_chars" },
    },
  )
  .refine((v) => !RESERVED_WORDS.includes(v.trim().toLowerCase()), {
    error: "This username is reserved",
    params: { code: "username_reserved" },
  });

const handleSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const result = validateHandle(value);
    if (result.ok) return;
    ctx.addIssue({
      code: "custom",
      error: `Invalid handle (${result.code})`,
      params: { code: result.code },
    });
  });

const handleAvailabilityQuerySchema = z.object({
  handle: z.string().trim().min(1),
});

export const VALID_GENRES = [
  "アクション",
  "コメディ",
  "ドラマ",
  "ファンタジー",
  "ホラー",
  "ミステリー",
  "ロマンス",
  "SF",
  "スポーツ",
  "アドベンチャー",
  "スリラー",
  "歴史",
  "音楽",
  "日常系",
  "異世界",
] as const;

export type Genre = (typeof VALID_GENRES)[number];

const genreSchema = z.enum(VALID_GENRES, {
  error: () => "Invalid genre",
});

export const profileUpdateSchema = z.object({
  username: usernameSchema.optional(),
  handle: handleSchema.optional(),
  selectedGenres: z
    .array(genreSchema)
    .max(15)
    .refine((genres) => new Set(genres).size === genres.length, {
      error: "Genres must not contain duplicates",
      params: { code: "duplicate_genre" },
    })
    .optional(),
  bio: commentSchema,
  favoriteQuote: commentSchema,
});

const userProfileSchema = z.object({
  id: z.string(),
  username: z.string(),
  handle: z.string().nullable(),
  bio: z.string().nullable(),
  favoriteQuote: z.string().nullable(),
  basicVisibility: z.enum(BASIC_VISIBILITIES),
  meishiVisibility: z.enum(SECTION_VISIBILITIES),
  achievementsVisibility: z.enum(SECTION_VISIBILITIES),
  watchHistoryVisibility: z.enum(SECTION_VISIBILITIES),
  oshiVisibility: z.enum(SECTION_VISIBILITIES),
  profileImageUrl: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const nowWatchingSchema = z.object({
  annictWorkId: z.number(),
  annictEpisodeId: z.number(),
  title: z.string(),
  titleEn: z.string().nullable(),
  seasonName: z.string().nullable(),
  seasonYear: z.number().nullable(),
  hostedImageUrl: z.string().nullable(),
  recordedAt: z.string(),
});

const blockedUserSchema = z.object({
  blockedId: z.string(),
  createdAt: z.string(),
  username: z.string(),
  profileImageUrl: z.string().nullable(),
});

// 画像バイナリの request body（webp / jpeg / png）。OpenAPI 3.1 では
// format: binary が content-encoding を意味しないため、生バイトは
// media type のキーだけで表し schema を置かない。バリデーションは
// ハンドラ側で Content-Type・サイズを見る。
const imageBinaryBody = {
  content: {
    "image/webp": {},
    "image/jpeg": {},
    "image/png": {},
  },
  required: true,
};

const jsonError = (description: string) => ({
  content: { "application/json": { schema: errorResponseSchema } },
  description,
});

export const getProfileRoute = createRoute({
  method: "get",
  path: "/profile",
  tags: ["me"],
  summary: "自分のプロフィールを取得する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      content: {
        "application/json": {
          schema: userProfileSchema.extend({
            nowWatching: nowWatchingSchema.nullable(),
          }),
        },
      },
      description: "プロフィール",
    },
    401: jsonError("未認証"),
    404: jsonError("プロフィールが存在しない"),
  },
});

export const getHandleAvailabilityRoute = createRoute({
  method: "get",
  path: "/handle-availability",
  tags: ["me"],
  summary: "ハンドルの形式と空きを確認する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { query: handleAvailabilityQuerySchema },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            available: z.boolean(),
            reason: z
              .enum([
                "handle_required",
                "handle_too_short",
                "handle_too_long",
                "handle_invalid_chars",
                "handle_reserved",
                "handle_taken",
              ])
              .nullable(),
          }),
        },
      },
      description: "ハンドルの利用可否",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const updateProfileRoute = createRoute({
  method: "put",
  path: "/profile",
  tags: ["me"],
  summary: "プロフィールを作成・更新する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: {
    body: {
      content: { "application/json": { schema: profileUpdateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: userProfileSchema } },
      description: "更新後のプロフィール",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
    409: jsonError("ハンドルがすでに使われている"),
  },
});

const profileVisibilitySchema = z
  .object({
    basicVisibility: z.enum(BASIC_VISIBILITIES).optional(),
    meishiVisibility: z.enum(SECTION_VISIBILITIES).optional(),
    achievementsVisibility: z.enum(SECTION_VISIBILITIES).optional(),
    watchHistoryVisibility: z.enum(SECTION_VISIBILITIES).optional(),
    oshiVisibility: z.enum(SECTION_VISIBILITIES).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    error: "At least one visibility is required",
  })
  .openapi({ minProperties: 1 });

export const updateVisibilityRoute = createRoute({
  method: "put",
  path: "/profile/visibility",
  tags: ["me"],
  summary:
    "マイページのセクションごとの公開範囲を更新する（指定したものだけ変える）",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: {
    body: {
      content: { "application/json": { schema: profileVisibilitySchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: userProfileSchema } },
      description: "更新後のプロフィール",
    },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const getBlocksRoute = createRoute({
  method: "get",
  path: "/blocks",
  tags: ["me"],
  summary: "自分がブロックしているユーザー一覧を取得する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      content: { "application/json": { schema: z.array(blockedUserSchema) } },
      description: "ブロック一覧（ブロック日時の降順）",
    },
    401: jsonError("未認証"),
  },
});

export const uploadAvatarRoute = createRoute({
  method: "put",
  path: "/profile/avatar",
  tags: ["me"],
  summary: "プロフィール画像（アバター）をアップロードする",
  description:
    "圧縮済み画像バイナリ（webp / jpeg / png、5MB まで）をそのまま body に載せる。",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { body: imageBinaryBody },
  responses: {
    200: {
      content: { "application/json": { schema: userProfileSchema } },
      description: "更新後のプロフィール",
    },
    400: jsonError("非対応の形式・空・サイズ超過"),
    401: jsonError("未認証"),
  },
});

export const uploadMeishiAssetRoute = createRoute({
  method: "post",
  path: "/meishi-assets",
  tags: ["me"],
  summary: "名刺エディタ用の画像をアップロードする",
  description:
    "圧縮済み画像バイナリ（webp / jpeg / png、500KB・ユーザーあたり 200 件まで）をそのまま body に載せる。",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: { body: imageBinaryBody },
  responses: {
    201: {
      content: {
        "application/json": {
          schema: z.object({ url: z.string() }),
        },
      },
      description: "アップロードした画像の配信 URL",
    },
    400: jsonError("非対応の形式・空・サイズ超過・件数上限"),
    401: jsonError("未認証"),
  },
});

export const uploadMeishiSnapshotRoute = createRoute({
  method: "post",
  path: "/meishi-snapshot",
  tags: ["me"],
  summary: "公開名刺スナップショットをアップロードする（上書き）",
  description: "PNG 画像バイナリ（5MB まで）をそのまま body に載せる。",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: {
    body: {
      content: {
        "image/png": {},
      },
      required: true,
    },
  },
  responses: {
    201: {
      content: {
        "application/json": { schema: z.object({ url: z.string() }) },
      },
      description: "アップロードしたスナップショットの配信 URL",
    },
    400: jsonError("PNG 以外・空・サイズ超過"),
    401: jsonError("未認証"),
  },
});

export const deleteMeishiSnapshotRoute = createRoute({
  method: "delete",
  path: "/meishi-snapshot",
  tags: ["me"],
  summary: "公開名刺スナップショットを削除する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  responses: {
    204: { description: "削除した（無くても 204）" },
    401: jsonError("未認証"),
  },
});

const deletionSummarySchema = z.object({
  watchHistories: z.number(),
  favorites: z.number(),
  friends: z.number(),
  tierLists: z.number(),
  workLists: z.number(),
});

const deletionFeedbackSchema = z
  .object({
    reasons: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
    freeText: z.string().trim().min(1).max(500).optional(),
  })
  .refine((v) => v.reasons.length > 0 || v.freeText !== undefined, {
    message: "Reason or comment is required",
  });

export const getDeletionSummaryRoute = createRoute({
  method: "get",
  path: "/deletion-summary",
  tags: ["me"],
  summary: "アカウント削除で消えるデータの件数を取得する",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  responses: {
    200: {
      content: { "application/json": { schema: deletionSummarySchema } },
      description: "削除対象データの件数",
    },
    401: jsonError("未認証"),
  },
});

export const postDeletionFeedbackRoute = createRoute({
  method: "post",
  path: "/deletion-feedback",
  tags: ["me"],
  summary: "退会理由を匿名で記録する",
  description:
    "退会フローで任意入力された理由を user_id と紐付けずに保存する（集計専用）。",
  security: bearerAuth,
  middleware: [requireAuth] as const,
  request: {
    body: {
      content: { "application/json": { schema: deletionFeedbackSchema } },
      required: true,
    },
  },
  responses: {
    201: { description: "記録した" },
    400: jsonError("入力エラー"),
    401: jsonError("未認証"),
  },
});

export const deleteMeRoute = createRoute({
  method: "delete",
  path: "/",
  tags: ["me"],
  summary: "自分のアカウントを削除する",
  description:
    "D1 のユーザーデータ・R2 の画像・Clerk ユーザー本体を削除する（審査要件の削除導線）。",
  security: bearerAuth,
  middleware: [requireAuthAllowDeleted] as const,
  responses: {
    204: { description: "削除した" },
    401: jsonError("未認証"),
  },
});
