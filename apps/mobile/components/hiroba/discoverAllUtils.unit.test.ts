import { describe, expect, it } from "vitest";
import { mergeDiscoverItems, sumDiscoverTotalCounts } from "./discoverAllUtils";
import type { PublicWorkListItem } from "@mobile/features/work-lists/useWorkLists";
import type { PublicTierListItem } from "@mobile/features/tier-lists/usePublicTierLists";
import type { PublicUserItem } from "@mobile/features/users/usePublicUsers";

function makeWorkList(
  id: number,
  over: Partial<PublicWorkListItem> = {},
): PublicWorkListItem {
  return {
    id,
    title: `リスト${id}`,
    description: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    owner: { userId: "u1", username: "a", profileImageUrl: null },
    itemCount: 3,
    likeCount: 10,
    likedByMe: false,
    thumbnails: [],
    ...over,
  };
}

function makeTierList(
  id: number,
  over: Partial<PublicTierListItem> = {},
): PublicTierListItem {
  return {
    kind: "season",
    id,
    title: `Tier${id}`,
    description: null,
    season: "2026-spring",
    annictWorkId: null,
    workTitle: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    owner: { userId: "u2", username: "b", profileImageUrl: null },
    itemCount: 5,
    likeCount: 20,
    likedByMe: false,
    thumbnails: [],
    ...over,
  };
}

function makeUser(
  id: string,
  over: Partial<PublicUserItem> = {},
): PublicUserItem {
  return {
    id,
    username: `user_${id}`,
    profileImageUrl: null,
    bio: null,
    favoriteQuote: null,
    genres: [],
    likeCount: 15,
    likedByMe: false,
    createdAt: "2026-01-03T00:00:00.000Z",
    meishiSnapshotUrl: null,
    ...over,
  };
}

describe("mergeDiscoverItems", () => {
  it("likes 順はいいね数の降順で並べ、同数なら新着順にする", () => {
    const merged = mergeDiscoverItems(
      [
        makeWorkList(1, {
          likeCount: 20,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      [
        makeTierList(2, {
          likeCount: 20,
          createdAt: "2026-01-05T00:00:00.000Z",
        }),
      ],
      [
        makeUser("u3", {
          likeCount: 30,
          createdAt: "2026-01-02T00:00:00.000Z",
        }),
      ],
      "likes",
    );
    expect(merged.map((m) => m.key)).toEqual([
      "user-u3",
      "tier-list-season-2",
      "work-list-1",
    ]);
  });

  it("new 順は作成日時の降順で並べる", () => {
    const merged = mergeDiscoverItems(
      [
        makeWorkList(1, {
          likeCount: 99,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      [
        makeTierList(2, {
          likeCount: 1,
          createdAt: "2026-01-05T00:00:00.000Z",
        }),
      ],
      [
        makeUser("u3", {
          likeCount: 50,
          createdAt: "2026-01-03T00:00:00.000Z",
        }),
      ],
      "new",
    );
    expect(merged.map((m) => m.key)).toEqual([
      "tier-list-season-2",
      "user-u3",
      "work-list-1",
    ]);
  });
});

describe("sumDiscoverTotalCounts", () => {
  it("すべて null なら null を返す", () => {
    expect(sumDiscoverTotalCounts([null, null, null])).toBeNull();
  });

  it("取得できた件数だけを合算する", () => {
    expect(sumDiscoverTotalCounts([10, null, 25])).toBe(35);
    expect(sumDiscoverTotalCounts([0, 0, 0])).toBe(0);
  });
});
