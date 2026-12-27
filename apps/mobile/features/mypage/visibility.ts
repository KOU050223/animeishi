import type { TFunction } from "i18next";
import type { PublicProfile } from "@mobile/features/user/publicProfile";
import type { InferRequestType } from "hono/client";
import type { apiClient } from "@mobile/lib/api";

export type SectionVisibility = "public" | "friends" | "private";
export type SectionAccess =
  PublicProfile["sections"][keyof PublicProfile["sections"]];
export type VisibilityInput = InferRequestType<
  (typeof apiClient.me.profile.visibility)["$put"]
>["json"];
export type ProfileSectionKey = keyof PublicProfile["sections"];

export const SECTION_VISIBILITIES: readonly SectionVisibility[] = [
  "public",
  "friends",
  "private",
];

/** 公開範囲の列名。PUT /me/profile/visibility と /me のプロフィールで同じ名前を使う */
export const VISIBILITY_FIELD = {
  basic: "basicVisibility",
  meishi: "meishiVisibility",
  achievements: "achievementsVisibility",
  watchHistory: "watchHistoryVisibility",
  oshi: "oshiVisibility",
} as const satisfies Record<ProfileSectionKey | "basic", keyof VisibilityInput>;

export function visibilityLabel(
  t: TFunction,
  visibility: SectionVisibility,
): string {
  switch (visibility) {
    case "public":
      return t("全体公開");
    case "friends":
      return t("交換した相手だけ");
    case "private":
      return t("自分だけに表示");
  }
}
