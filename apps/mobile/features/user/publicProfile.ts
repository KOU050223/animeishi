import type { InferResponseType } from "hono/client";
import type { apiClient } from "@mobile/lib/api";

type PublicUserResponse = InferResponseType<
  (typeof apiClient.user)[":uid"]["$get"],
  200
>;

/** 同じパスはブラウザ向けに HTML も返すので、JSON の形だけを取り出す */
export type PublicProfile = Extract<PublicUserResponse, { id: string }>;
export type NowWatching = NonNullable<PublicProfile["nowWatching"]>;

export const publicProfileKeys = {
  all: ["public-profile"] as const,
  /** 閲覧者を問わず、このユーザーの公開プロフィールすべて（無効化用） */
  user: (uid: string) => [...publicProfileKeys.all, uid] as const,
  /** 閲覧者ごとに内容（友達だけに見える項目）が変わるので閲覧者で分ける */
  detail: (uid: string, viewerId: string | null | undefined) =>
    [...publicProfileKeys.user(uid), viewerId ?? "guest"] as const,
  lookup: (
    kind: "uid" | "handle",
    value: string,
    viewerId: string | null | undefined,
  ) =>
    [
      ...publicProfileKeys.all,
      "lookup",
      kind,
      value,
      viewerId ?? "guest",
    ] as const,
};
