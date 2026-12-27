import {
  and,
  eq,
  exists,
  inArray,
  ne,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { friends } from "../friends/schema.db";
import { users } from "./schema.db";
import type { DrizzleDb } from "@api/db/client";
import type { User } from "@api/db/schema";

export const SECTION_VISIBILITIES = ["public", "friends", "private"] as const;
export const BASIC_VISIBILITIES = ["public", "friends"] as const;
export type SectionVisibility = (typeof SECTION_VISIBILITIES)[number];
export type BasicVisibility = (typeof BASIC_VISIBILITIES)[number];

/** 基本情報以外の、公開範囲を持つセクション */
export const PROFILE_SECTIONS = [
  "meishi",
  "achievements",
  "watchHistory",
  "oshi",
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

export type ProfileVisibility = {
  basic: BasicVisibility;
} & Record<ProfileSection, SectionVisibility>;

export type ViewerRelation = "self" | "friend" | "other";

/**
 * visible: 見せる / friends_only: 交換すると見られる（見出しだけ出す） / hidden: 見出しも出さない
 */
export type SectionAccess = "visible" | "friends_only" | "hidden";

export function profileVisibilityOf(user: User): ProfileVisibility {
  return {
    basic: user.basicVisibility,
    meishi: user.meishiVisibility,
    achievements: user.achievementsVisibility,
    watchHistory: user.watchHistoryVisibility,
    oshi: user.oshiVisibility,
  };
}

export function sectionAccess(
  visibility: SectionVisibility,
  relation: ViewerRelation,
): SectionAccess {
  if (relation === "self" || visibility === "public") return "visible";
  if (visibility === "friends") {
    return relation === "friend" ? "visible" : "friends_only";
  }
  return "hidden";
}

export function canView(
  visibility: SectionVisibility,
  relation: ViewerRelation,
): boolean {
  return sectionAccess(visibility, relation) === "visible";
}

/** フレンド（交換した相手）に見せてよい。近況・ダイジェストなど相手がフレンドに限られる場面で使う */
export function visibleToFriends(column: SQLWrapper) {
  return ne(column, "private");
}

export async function viewerRelationTo(
  db: DrizzleDb,
  viewerId: string | undefined,
  targetId: string,
): Promise<ViewerRelation> {
  if (!viewerId) return "other";
  if (viewerId === targetId) return "self";
  const row = await db.query.friends.findFirst({
    where: and(eq(friends.userId, viewerId), eq(friends.friendId, targetId)),
    columns: { id: true },
  });
  return row ? "friend" : "other";
}

/**
 * フレンドに見せてよい近況。視聴ステータスは視聴履歴、推し・ティア表は推しの公開範囲に従う。
 * users を結合したクエリの WHERE に使う
 */
export function activityVisibleToFriends(activityType: SQLWrapper) {
  return or(
    and(
      eq(activityType, "watch_status"),
      visibleToFriends(users.watchHistoryVisibility),
    ),
    and(
      inArray(activityType, [
        "favorite_added",
        "tier_list_created",
        "tier_list_shared",
      ]),
      visibleToFriends(users.oshiVisibility),
    ),
  );
}

/**
 * viewerId から見て、ownerId のセクションが見えるか（SQL 用）。本人・全体公開、
 * または「交換した相手だけ」で viewerId がフレンドのとき真
 */
export function sectionVisibleTo(
  db: DrizzleDb,
  column: SQLWrapper,
  ownerId: SQLWrapper,
  viewerId: string,
) {
  return or(
    eq(ownerId, viewerId),
    eq(column, "public"),
    and(
      eq(column, "friends"),
      exists(
        db
          .select({ one: sql`1` })
          .from(friends)
          .where(
            and(eq(friends.userId, viewerId), eq(friends.friendId, ownerId)),
          ),
      ),
    ),
  );
}
