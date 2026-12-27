import { createRoute, z } from "@hono/zod-openapi";
import { bearerAuth, errorResponseSchema } from "@api/lib/openapi";
import {
  socialLinkKinds,
  socialLinkVisibilities,
} from "../social-links/schema";
import { ACHIEVEMENT_KINDS } from "../achievements/definitions";

const watchSummarySchema = z.object({
  watchedCount: z.number(),
  watchingCount: z.number(),
  wannaWatchCount: z.number(),
  syncedAt: z.string().nullable(),
});

const favoritesSummarySchema = z.object({
  count: z.number(),
  titles: z.array(z.string()),
});

const sectionAccessSchema = z
  .enum(["visible", "friends_only", "hidden"])
  .openapi({
    description:
      "visible: 中身を返す / friends_only: 交換すると見られる（見出しだけ出す） / hidden: 見出しも出さない",
  });

const earnedAchievementSchema = z.object({
  id: z.string(),
  kind: z.enum(ACHIEVEMENT_KINDS),
  threshold: z.number().nullable(),
  work: z.object({ annictWorkId: z.number(), title: z.string() }).optional(),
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

const publicUserCardSchema = z.object({
  id: z.string(),
  username: z.string(),
  handle: z.string().nullable(),
  bio: z.string().nullable(),
  favoriteQuote: z.string().nullable(),
  profileImageUrl: z.string().nullable(),
  meishiSnapshotUrl: z.string().nullable(),
  genres: z.array(z.string()),
  socialLinks: z.array(
    z.object({
      kind: z.enum(socialLinkKinds),
      value: z.string(),
      visibility: z.enum(socialLinkVisibilities),
      url: z.string(),
    }),
  ),
  sections: z.object({
    meishi: sectionAccessSchema,
    achievements: sectionAccessSchema,
    watchHistory: sectionAccessSchema,
    oshi: sectionAccessSchema,
  }),
  /** 視聴履歴が見られないときは null（nowWatching も同じ） */
  watchSummary: watchSummarySchema.nullable(),
  nowWatching: nowWatchingSchema.nullable(),
  /** 推しが見られないときは null */
  favorites: favoritesSummarySchema.nullable(),
  /** 実績が見られないときは null。獲得済みのものだけを返す */
  achievements: z.array(earnedAchievementSchema).nullable(),
});

const htmlPage = z.string().openapi({ format: "html" });

const publicUserResponses = {
  200: {
    content: {
      "application/json": { schema: publicUserCardSchema },
      "text/html": { schema: htmlPage },
    },
    description: "公開名刺",
  },
  404: {
    content: {
      "application/json": { schema: errorResponseSchema },
      "text/html": { schema: htmlPage },
    },
    description:
      "存在しない・基本情報が交換した相手だけで未交換・ブロック関係にある",
  },
} as const;

export const getPublicUserByHandleRoute = createRoute({
  method: "get",
  path: "/by-handle/{handle}",
  tags: ["user"],
  summary:
    "ハンドルから公開名刺を取得する（Accept で JSON / OGP HTML を出し分け）",
  description:
    "認証は任意。サインイン済みならブロック関係にある相手を 404 にする。",
  security: [...bearerAuth, {}],
  request: {
    params: z.object({
      handle: z.string().min(1).openapi({ example: "uomi" }),
    }),
  },
  responses: publicUserResponses,
});

export const getPublicUserRoute = createRoute({
  method: "get",
  path: "/{uid}",
  tags: ["user"],
  summary: "公開名刺を取得する（Accept で JSON / OGP HTML を出し分け）",
  description:
    "認証は任意。サインイン済みならブロック関係にある相手を 404 にする。",
  security: [...bearerAuth, {}],
  request: {
    params: z.object({
      uid: z.string().min(1).openapi({ example: "user_xxxxxxxxxxxx" }),
    }),
  },
  responses: publicUserResponses,
});
