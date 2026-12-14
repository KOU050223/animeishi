import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { setupTestDb } from "../../test-utils/setup-db";
import { createDb } from "@api/db/client";
import { announcements as announcementsTable } from "./schema.db";
import { announcements } from "./index";

const HOUR = 60 * 60 * 1000;

type Row = typeof announcementsTable.$inferInsert;

async function insert(rows: Partial<Row>[]) {
  const now = Date.now();
  await createDb(env.DB)
    .insert(announcementsTable)
    .values(
      rows.map((r, i) => ({
        titleJa: `お知らせ${i}`,
        bodyJa: "本文",
        startsAt: new Date(now - HOUR),
        createdAt: new Date(now),
        ...r,
      })),
    );
}

async function list(query: string) {
  const res = await announcements.request(`/?${query}`, {}, { DB: env.DB });
  expect(res.status).toBe(200);
  const json = await res.json<{
    announcements: { titleJa: string; linkUrl: string | null }[];
  }>();
  return json.announcements.map((a) => a.titleJa);
}

describe("GET /announcements", () => {
  beforeEach(async () => {
    await setupTestDb(env.DB);
  });

  it("公開期間内のものを古い順に返す", async () => {
    const now = Date.now();
    await insert([
      { titleJa: "新しい", startsAt: new Date(now - HOUR) },
      { titleJa: "古い", startsAt: new Date(now - 2 * HOUR) },
      { titleJa: "まだ", startsAt: new Date(now + HOUR) },
      { titleJa: "終了", endsAt: new Date(now - 1000) },
      { titleJa: "終了前", endsAt: new Date(now + HOUR) },
    ]);

    expect(await list("platform=ios")).toEqual(["古い", "新しい", "終了前"]);
  });

  it("対象外のプラットフォームのものは返さない", async () => {
    await insert([
      { titleJa: "全部", platforms: "all" },
      { titleJa: "iOS", platforms: "ios" },
      { titleJa: "Web", platforms: "web" },
    ]);

    expect(await list("platform=ios")).toEqual(["全部", "iOS"]);
    expect(await list("platform=web")).toEqual(["全部", "Web"]);
    expect(await list("platform=android")).toEqual(["全部"]);
  });

  it("版の範囲（両端を含む）に入るものだけを返す", async () => {
    await insert([
      { titleJa: "1.2 以上", minAppVersion: "1.2.0" },
      { titleJa: "1.2 以下", maxAppVersion: "1.2.0" },
      { titleJa: "指定なし" },
    ]);

    expect(await list("platform=ios&appVersion=1.1.9")).toEqual([
      "1.2 以下",
      "指定なし",
    ]);
    expect(await list("platform=ios&appVersion=1.2.0")).toEqual([
      "1.2 以上",
      "1.2 以下",
      "指定なし",
    ]);
    expect(await list("platform=ios&appVersion=1.10.0")).toEqual([
      "1.2 以上",
      "指定なし",
    ]);
    // 版が分からないときは、版で絞ったものは出さない
    expect(await list("platform=ios")).toEqual(["指定なし"]);
  });

  it("platform が無い・不正なときは 400 を返す", async () => {
    for (const query of ["", "platform=mac"]) {
      const res = await announcements.request(`/?${query}`, {}, { DB: env.DB });
      expect(res.status).toBe(400);
    }
  });
});
