import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchStaticSeasonWorks,
  seasonMetadata,
  staticSeasonParams,
} from "./seasonStatic";

function sampleWork(annictWorkId: number, title: string) {
  return {
    annictWorkId,
    nodeId: `node-${annictWorkId}`,
    state: null,
    title,
    titleKana: null,
    titleEn: null,
    seasonName: "2026-autumn",
    seasonYear: 2026,
    imageUrl: null,
    malAnimeId: null,
    media: "TV",
    watchersCount: 100,
    resolvedImageUrl: null,
    hostedImageUrl: null,
    genres: null,
  };
}

describe("staticSeasonParams", () => {
  it("JST 基準で今期と前期の 2 シーズンを返す", () => {
    expect(staticSeasonParams(new Date("2026-10-15T00:00:00Z"))).toEqual([
      "2026-autumn",
      "2026-summer",
    ]);
  });

  it("冬クールの前期は前年の秋になる", () => {
    expect(staticSeasonParams(new Date("2027-01-01T00:00:00+09:00"))).toEqual([
      "2027-winter",
      "2026-autumn",
    ]);
  });
});

describe("seasonMetadata", () => {
  it("有効なシーズンに title・description・canonical・OGP を返す", () => {
    const meta = seasonMetadata("2026-autumn");
    expect(meta?.title).toBe("2026年秋アニメ一覧 - アニ名刺");
    expect(meta?.description).toContain("2026年秋");
    expect(meta?.alternates?.canonical).toBe(
      "https://animeishi.uomi.dev/season/2026-autumn",
    );
    expect(meta?.openGraph?.title).toBe("2026年秋アニメ一覧 - アニ名刺");
    expect(meta?.twitter?.title).toBe("2026年秋アニメ一覧 - アニ名刺");
  });

  it("不正なパラメータやプレースホルダには null を返す", () => {
    expect(seasonMetadata(undefined)).toBeNull();
    expect(seasonMetadata("[season]")).toBeNull();
    expect(seasonMetadata("2026")).toBeNull();
    expect(seasonMetadata("2026-fall")).toBeNull();
  });
});

describe("fetchStaticSeasonWorks", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ページネーションを辿って全作品を取得し、重複を除く", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          works: [sampleWork(1, "作品A"), sampleWork(2, "作品B")],
          hasNextPage: true,
          endCursor: "cursor-1",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          works: [sampleWork(2, "作品B"), sampleWork(3, "作品C")],
          hasNextPage: false,
          endCursor: null,
        }),
      );

    const works = await fetchStaticSeasonWorks("2026-autumn", {
      apiOrigin: "https://api.example.com/",
      fetchFn: fetchMock,
    });

    expect(works?.map((w) => w.annictWorkId)).toEqual([1, 2, 3]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://api.example.com/public/works/season?season=2026-autumn",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://api.example.com/public/works/season?season=2026-autumn&after=cursor-1",
    );
  });

  it("不正なシーズンまたは API URL 未設定なら fetch せず null を返す", async () => {
    const fetchMock = vi.fn<typeof fetch>();

    expect(
      await fetchStaticSeasonWorks("[season]", {
        apiOrigin: "https://api.example.com",
        fetchFn: fetchMock,
      }),
    ).toBeNull();
    expect(
      await fetchStaticSeasonWorks("2026-autumn", {
        apiOrigin: "",
        fetchFn: fetchMock,
      }),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("API がエラーやネットワーク障害を起こしたら警告を出して null にフォールバックする", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("connect ECONNREFUSED"));

    const works = await fetchStaticSeasonWorks("2026-autumn", {
      apiOrigin: "http://localhost:8787",
      fetchFn: fetchMock,
    });

    expect(works).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it("HTTP 404 はリトライせず null にフォールバックする", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("Not Found", { status: 404 }));

    const works = await fetchStaticSeasonWorks("2026-autumn", {
      apiOrigin: "https://api.example.com",
      fetchFn: fetchMock,
    });

    expect(works).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });
});
