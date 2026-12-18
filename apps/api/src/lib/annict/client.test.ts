import { describe, it, expect, vi } from "vitest";
import {
  AnnictApiError,
  annictGraphQL,
  exchangeAnnictCode,
  fetchAnnictLibraryEntries,
  fetchAnnictTokenInfo,
  fetchAnnictWorkByAnnictId,
  searchAnnictWorksBySeason,
  searchAnnictWorksByTitle,
  ANNICT_GRAPHQL_ENDPOINT,
  ANNICT_TOKEN_ENDPOINT,
  ANNICT_TOKEN_INFO_ENDPOINT,
} from "@api/lib/annict";
import {
  isPersistableState,
  ANNICT_ALL_STATUS_STATES,
} from "@api/lib/annict/statusState";
import {
  createAnnictRecord,
  deleteAnnictRecord,
  expandSeasonQuery,
  fetchAnnictEpisodeByAnnictId,
  fetchAnnictSeasonWatchingProgress,
  fetchAnnictViewerRecords,
  fetchAnnictWorkDetail,
  fetchAnnictWorkEpisodes,
  fetchAnnictWorksEpisodeIds,
  normalizeAnnictSeasonName,
  searchAnnictWorksByTitles,
  titleSearchVariants,
} from "@api/lib/annict/client";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

describe("annictGraphQL", () => {
  it("Authorization ヘッダと query/variables を載せて POST する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { viewer: { id: 1 } } }));

    const data = await annictGraphQL<{ viewer: { id: number } }>(
      "tok_abc",
      "query { viewer { id } }",
      { foo: "bar" },
      fetchMock,
    );

    expect(data).toEqual({ viewer: { id: 1 } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(ANNICT_GRAPHQL_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer tok_abc");
    expect(JSON.parse(init.body)).toEqual({
      query: "query { viewer { id } }",
      variables: { foo: "bar" },
    });
  });

  it("GraphQL errors を AnnictApiError に変換する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ errors: [{ message: "boom" }] }));

    await expect(annictGraphQL("t", "q", {}, fetchMock)).rejects.toMatchObject({
      name: "AnnictApiError",
      message: "boom",
    });
  });

  it("HTTP エラーを status 付き AnnictApiError にする", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("nope", { status: 500 }));

    await expect(annictGraphQL("t", "q", {}, fetchMock)).rejects.toMatchObject({
      status: 500,
    });
  });

  it("fetch の reject（ネットワーク障害）を通信失敗の AnnictApiError に正規化する", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));

    await expect(annictGraphQL("t", "q", {}, fetchMock)).rejects.toMatchObject({
      name: "AnnictNetworkError",
      kind: "network",
    });
  });

  it("2xx の非 JSON 応答を AnnictApiError に正規化する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response("<html>not json</html>", { status: 200 }),
      );

    await expect(annictGraphQL("t", "q", {}, fetchMock)).rejects.toBeInstanceOf(
      AnnictApiError,
    );
  });
});

describe("exchangeAnnictCode", () => {
  it("authorization_code grant を form-encoded で送る", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        access_token: "at_123",
        token_type: "bearer",
        scope: "read write",
        created_at: 1700000000,
      }),
    );

    const token = await exchangeAnnictCode(
      {
        code: "code_xyz",
        clientId: "cid",
        clientSecret: "secret",
        redirectUri: "animeishi://annict",
      },
      fetchMock,
    );

    expect(token.access_token).toBe("at_123");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(ANNICT_TOKEN_ENDPOINT);
    const params = new URLSearchParams(init.body as string);
    expect(params.get("grant_type")).toBe("authorization_code");
    expect(params.get("code")).toBe("code_xyz");
    expect(params.get("client_id")).toBe("cid");
    expect(params.get("client_secret")).toBe("secret");
    expect(params.get("redirect_uri")).toBe("animeishi://annict");
  });

  it("失敗時は status 付き AnnictApiError", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("invalid_grant", { status: 400 }));

    await expect(
      exchangeAnnictCode(
        {
          code: "bad",
          clientId: "c",
          clientSecret: "s",
          redirectUri: "r",
        },
        fetchMock,
      ),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 400 });
  });
});

describe("normalizeAnnictSeasonName", () => {
  it("enum のシーズン名を年付きの小文字形式にする", () => {
    expect(normalizeAnnictSeasonName("AUTUMN", 2026)).toBe("2026-autumn");
    expect(normalizeAnnictSeasonName("WINTER", 2025)).toBe("2025-winter");
  });

  it("既に年付き形式の値はそのまま返す", () => {
    expect(normalizeAnnictSeasonName("2026-spring", 2026)).toBe("2026-spring");
  });

  it("年が不明なら小文字化だけする", () => {
    expect(normalizeAnnictSeasonName("SUMMER", null)).toBe("summer");
  });

  it("シーズン名が無ければ null を返す", () => {
    expect(normalizeAnnictSeasonName(null, 2026)).toBeNull();
  });
});

describe("fetchAnnictLibraryEntries", () => {
  function libraryPage(
    nodes: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null },
  ): Response {
    return jsonResponse({
      data: { viewer: { libraryEntries: { pageInfo, nodes } } },
    });
  }

  function node(
    annictId: number,
    state: string | null,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      status: state === null ? null : { state },
      work: {
        annictId,
        title: `作品${annictId}`,
        titleKana: null,
        titleEn: null,
        seasonName: "SPRING",
        seasonYear: 2026,
        image: { recommendedImageUrl: `https://img/${annictId}.jpg` },
        ...overrides,
      },
    };
  }

  it("全ページを after カーソルで辿って平坦化する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        libraryPage([node(1, "WATCHING")], {
          hasNextPage: true,
          endCursor: "cursor1",
        }),
      )
      .mockResolvedValueOnce(
        libraryPage([node(2, "WATCHED")], {
          hasNextPage: false,
          endCursor: null,
        }),
      );

    const { entries, coverage } = await fetchAnnictLibraryEntries(
      "tok",
      fetchMock,
    );

    expect(coverage).toBe("full");
    expect(entries.map((e) => e.annictWorkId)).toEqual([1, 2]);
    expect(entries[0]?.state).toBe("WATCHING");
    expect(entries[0]?.imageUrl).toBe("https://img/1.jpg");
    expect(entries[0]?.seasonName).toBe("2026-spring");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(secondBody.variables.after).toBe("cursor1");
  });

  it("work が null のノードがあれば取得済みの作品を部分結果として返す", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      libraryPage(
        [node(1, "WATCHING"), { status: { state: "WATCHED" }, work: null }],
        {
          hasNextPage: false,
          endCursor: null,
        },
      ),
    );

    const { entries, coverage } = await fetchAnnictLibraryEntries(
      "tok",
      fetchMock,
    );

    expect(coverage).toBe("partial");
    expect(entries.map((e) => e.annictWorkId)).toEqual([1]);
  });

  it("status が null のノードは state=null で返す（呼び出し側で保存可否を判定）", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        libraryPage([node(3, null)], { hasNextPage: false, endCursor: null }),
      );

    const { entries } = await fetchAnnictLibraryEntries("tok", fetchMock);

    expect(entries).toHaveLength(1);
    expect(entries[0]?.state).toBeNull();
  });

  it("recommendedImageUrl が空なら別の Annict 画像 URL にフォールバックする", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      libraryPage(
        [
          node(4, "WATCHING", {
            image: {
              recommendedImageUrl: null,
              facebookOgImageUrl: "https://img/4-og.jpg",
              twitterBiggerAvatarUrl: "https://img/4-twitter-bigger.jpg",
              twitterAvatarUrl: "https://img/4-twitter.jpg",
              twitterNormalAvatarUrl: "https://img/4-twitter-normal.jpg",
              twitterMiniAvatarUrl: "https://img/4-twitter-mini.jpg",
            },
          }),
        ],
        { hasNextPage: false, endCursor: null },
      ),
    );

    const { entries } = await fetchAnnictLibraryEntries("tok", fetchMock);

    expect(entries[0]?.imageUrl).toBe("https://img/4-og.jpg");
  });

  it("Annict の internalUrl が返る場合は最優先で使う", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      libraryPage(
        [
          node(6, "WATCHING", {
            image: {
              internalUrl: "https://imgproxy.annict.test/works/6.jpg",
              recommendedImageUrl: "https://img/6-recommended.jpg",
              facebookOgImageUrl: "https://img/6-og.jpg",
              twitterBiggerAvatarUrl: "https://img/6-twitter-bigger.jpg",
              twitterAvatarUrl: "https://img/6-twitter.jpg",
              twitterNormalAvatarUrl: "https://img/6-twitter-normal.jpg",
              twitterMiniAvatarUrl: "https://img/6-twitter-mini.jpg",
            },
          }),
        ],
        { hasNextPage: false, endCursor: null },
      ),
    );

    const { entries } = await fetchAnnictLibraryEntries("tok", fetchMock);

    expect(entries[0]?.imageUrl).toBe(
      "https://imgproxy.annict.test/works/6.jpg",
    );
  });

  it("hasNextPage が true で endCursor が null なら部分結果を返さない", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      libraryPage([node(1, "WATCHING")], {
        hasNextPage: true,
        endCursor: null,
      }),
    );

    await expect(
      fetchAnnictLibraryEntries("tok", fetchMock),
    ).rejects.toMatchObject({
      name: "AnnictLibraryPaginationError",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("同一 endCursor が再出現したら AnnictLibraryPaginationError(502) で失敗（部分同期を成功扱いにしない）", async () => {
    // Response の body は一度しか読めないため、呼び出しごとに新しい Response を返す。
    const fetchMock = vi.fn().mockImplementation(() =>
      libraryPage([node(1, "WATCHING")], {
        hasNextPage: true,
        endCursor: "stuck",
      }),
    );

    await expect(
      fetchAnnictLibraryEntries("tok", fetchMock),
    ).rejects.toMatchObject({
      name: "AnnictLibraryPaginationError",
      status: 502,
    });
  });

  it("viewer が null なら空のライブラリとみなさない", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { viewer: null } }));

    await expect(
      fetchAnnictLibraryEntries("tok", fetchMock),
    ).rejects.toMatchObject({
      name: "AnnictApiError",
      status: 502,
    });
  });
});

describe("fetchAnnictWorkByAnnictId", () => {
  it("annictId から取得した作品でも画像 URL をフォールバックする", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: {
          searchWorks: {
            nodes: [
              {
                id: "node-10",
                annictId: 10,
                title: "作品10",
                titleKana: null,
                titleEn: null,
                seasonName: null,
                seasonYear: null,
                image: {
                  recommendedImageUrl: null,
                  facebookOgImageUrl: null,
                  twitterBiggerAvatarUrl: "https://img/10-twitter-bigger.jpg",
                  twitterAvatarUrl: "https://img/10-twitter.jpg",
                  twitterNormalAvatarUrl: "https://img/10-twitter-normal.jpg",
                  twitterMiniAvatarUrl: "https://img/10-twitter-mini.jpg",
                },
              },
            ],
          },
        },
      }),
    );

    const work = await fetchAnnictWorkByAnnictId("tok", 10, fetchMock);

    expect(work?.imageUrl).toBe("https://img/10-twitter-bigger.jpg");
  });
});

describe("fetchAnnictTokenInfo", () => {
  it("Bearer トークンで token/info を叩き所有者を返す", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        resource_owner_id: 42,
        scope: ["read", "write"],
        expires_in: null,
        created_at: 1700000000,
      }),
    );

    const info = await fetchAnnictTokenInfo("tok", fetchMock);

    expect(info.resource_owner_id).toBe(42);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(ANNICT_TOKEN_INFO_ENDPOINT);
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("401 は AnnictApiError(status=401)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 401 }));

    await expect(fetchAnnictTokenInfo("bad", fetchMock)).rejects.toMatchObject({
      status: 401,
    });
  });
});

describe("searchAnnictWorksByTitle", () => {
  function searchPage(
    nodes: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null },
  ): Response {
    return jsonResponse({ data: { searchWorks: { pageInfo, nodes } } });
  }

  function workNode(annictId: number, overrides: Record<string, unknown> = {}) {
    return {
      id: `node-${annictId}`,
      annictId,
      title: `作品${annictId}`,
      titleKana: null,
      titleEn: null,
      seasonName: "SPRING",
      seasonYear: 2026,
      image: { recommendedImageUrl: `https://img/${annictId}.jpg` },
      ...overrides,
    };
  }

  it("タイトルで検索し作品メタを整形して返す", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      searchPage([workNode(1), workNode(2)], {
        hasNextPage: true,
        endCursor: "cursor1",
      }),
    );

    const result = await searchAnnictWorksByTitle(
      "tok",
      "進撃",
      null,
      fetchMock,
    );

    expect(result.works.map((w) => w.annictWorkId)).toEqual([1, 2]);
    expect(result.works[0]?.nodeId).toBe("node-1");
    expect(result.works[0]?.seasonName).toBe("2026-spring");
    expect(result.works[0]?.state).toBeNull();
    expect(result.works[0]?.imageUrl).toBe("https://img/1.jpg");
    expect(result.hasNextPage).toBe(true);
    expect(result.endCursor).toBe("cursor1");

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.titles).toEqual(["進撃"]);
    expect(body.variables.after).toBeNull();
  });

  it("カタカナ・全角の検索語は揺れを並べて 1 回で問い合わせる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksByTitle("tok", "ケイオン", null, fetchMock, {
      orderByWatchersCount: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.titles).toEqual(["ケイオン", "けいおん"]);
  });

  it("after カーソルを variables に載せる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(3)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksByTitle("tok", "鬼滅", "cursorX", fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.after).toBe("cursorX");
  });

  it("searchWorks が null なら空結果を返す", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { searchWorks: null } }));

    const result = await searchAnnictWorksByTitle(
      "tok",
      "存在しない",
      null,
      fetchMock,
    );

    expect(result.works).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
    expect(result.endCursor).toBeNull();
  });

  it("検索 UI 指定（orderByWatchersCount）は watchersCount 降順で問い合わせる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksByTitle("tok", "進撃", null, fetchMock, {
      orderByWatchersCount: true,
    });

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.query).toContain("field: WATCHERS_COUNT");
    expect(body.query).toContain("direction: DESC");
  });

  it("既定（照合用途）は orderBy を付けず関連度順で問い合わせる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksByTitle("tok", "進撃", null, fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.query).not.toContain("orderBy");
  });

  it("検索結果でも画像 URL をフォールバックする", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      searchPage(
        [
          workNode(5, {
            image: {
              recommendedImageUrl: null,
              facebookOgImageUrl: null,
              twitterBiggerAvatarUrl: null,
              twitterAvatarUrl: "https://img/5-twitter.jpg",
              twitterNormalAvatarUrl: "https://img/5-twitter-normal.jpg",
              twitterMiniAvatarUrl: "https://img/5-twitter-mini.jpg",
            },
          }),
        ],
        { hasNextPage: false, endCursor: null },
      ),
    );

    const result = await searchAnnictWorksByTitle(
      "tok",
      "作品5",
      null,
      fetchMock,
    );

    expect(result.works[0]?.imageUrl).toBe("https://img/5-twitter.jpg");
  });
});

describe("titleSearchVariants", () => {
  it("カタカナにはひらがな版、ひらがなにはカタカナ版を並べる", () => {
    expect(titleSearchVariants("ユルキャン")).toEqual([
      "ユルキャン",
      "ゆるきゃん",
    ]);
    expect(titleSearchVariants("ぶるーろっく")).toEqual([
      "ぶるーろっく",
      "ブルーロック",
    ]);
  });

  it("全角英数字・半角カナは NFKC でそろえた版を並べる", () => {
    expect(titleSearchVariants("ＳＰＹ")).toEqual(["ＳＰＹ", "SPY"]);
    expect(titleSearchVariants("ﾌﾞﾙｰﾛｯｸ")).toEqual([
      "ﾌﾞﾙｰﾛｯｸ",
      "ブルーロック",
      "ぶるーろっく",
    ]);
  });

  it("半角記号には全角版を並べる（「けいおん!」で「けいおん！」に当てる）", () => {
    expect(titleSearchVariants("けいおん!")).toContain("けいおん！");
  });

  it("漢字だけの検索語は揺れを足さない", () => {
    expect(titleSearchVariants("鬼滅")).toEqual(["鬼滅"]);
  });
});

describe("searchAnnictWorksByTitles", () => {
  function searchPage(nodes: unknown[]): Response {
    return jsonResponse({
      data: {
        searchWorks: {
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes,
        },
      },
    });
  }

  function graphqlErrors(message: string): Response {
    return jsonResponse({ errors: [{ message }] });
  }

  function workNode(annictId: number, overrides: Record<string, unknown> = {}) {
    return {
      id: `node-${annictId}`,
      annictId,
      title: `作品${annictId}`,
      titleKana: null,
      titleEn: null,
      seasonName: null,
      seasonYear: null,
      image: null,
      ...overrides,
    };
  }

  function titlesOf(fetchMock: ReturnType<typeof vi.fn>, call: number) {
    const body = JSON.parse(fetchMock.mock.calls[call]![1].body as string) as {
      variables: { titles: string[] };
    };
    return body.variables.titles;
  }

  it("複数タイトルを 1 クエリの titles 変数でまとめて検索する", async () => {
    const fetchMock = vi.fn().mockResolvedValue(searchPage([workNode(1)]));

    const works = await searchAnnictWorksByTitles(
      "tok",
      ["作品1", "作品2"],
      fetchMock,
    );

    expect(works.map((w) => w.annictWorkId)).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(titlesOf(fetchMock, 0)).toEqual(["作品1", "作品2"]);
  });

  it("照合用のまとめ検索は orderBy を付けず関連度順で問い合わせる", async () => {
    const fetchMock = vi.fn().mockResolvedValue(searchPage([workNode(1)]));

    await searchAnnictWorksByTitles("tok", ["作品1"], fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.query).not.toContain("orderBy");
  });

  it("LIKE が解釈できない制御文字を取り除いて検索する", async () => {
    const fetchMock = vi.fn().mockResolvedValue(searchPage([workNode(1)]));

    await searchAnnictWorksByTitles(
      "tok",
      ["作品\u0000名", "\u0007作品2\u009f"],
      fetchMock,
    );

    expect(titlesOf(fetchMock, 0)).toEqual(["作品名", "作品2"]);
  });

  it("サニタイズで空になったタイトルは Annict に送らない", async () => {
    const fetchMock = vi.fn().mockResolvedValue(searchPage([workNode(1)]));

    await searchAnnictWorksByTitles("tok", ["作品1", "\u0000"], fetchMock);

    expect(titlesOf(fetchMock, 0)).toEqual(["作品1"]);
  });

  it("全タイトルがサニタイズで空なら Annict を呼ばず空配列を返す", async () => {
    const fetchMock = vi.fn();

    const works = await searchAnnictWorksByTitles("tok", ["\u0000"], fetchMock);

    expect(works).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("union クエリが GraphQL エラーで落ちたらタイトルごとに検索し直し、失敗したタイトルだけを落とす", async () => {
    const fetchMock = vi.fn().mockImplementation(async (_input, init) => {
      const body = JSON.parse((init?.body as string) ?? "{}") as {
        variables: { titles: string[] };
      };
      const titles = body.variables.titles;
      if (titles.length > 1 || titles.includes("壊れた作品")) {
        return graphqlErrors("syntax error at or near");
      }
      return searchPage([workNode(10)]);
    });

    const works = await searchAnnictWorksByTitles(
      "tok",
      ["作品1", "壊れた作品", "作品3"],
      fetchMock,
    );

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(titlesOf(fetchMock, 1)).toEqual(["作品1"]);
    expect(titlesOf(fetchMock, 2)).toEqual(["壊れた作品"]);
    expect(titlesOf(fetchMock, 3)).toEqual(["作品3"]);
    expect(works.map((w) => w.annictWorkId)).toEqual([10, 10]);
  });

  it("タイトルごとの再検索も全滅したら上流障害としてエラーを投げる", async () => {
    // Response の body は一度しか読めないため呼び出しごとに作り直す。
    const fetchMock = vi
      .fn()
      .mockImplementation(async () => graphqlErrors("internal error"));

    await expect(
      searchAnnictWorksByTitles("tok", ["作品1", "作品2"], fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("単一タイトルのクエリが GraphQL エラーなら全滅としてエラーを投げる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(graphqlErrors("LIKE pattern must not end"));

    await expect(
      searchAnnictWorksByTitles("tok", ["壊れた作品"], fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("HTTP 200 の不正 JSON 応答はフォールバックせずそのまま投げる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response("<html>maintenance</html>", { status: 200 }),
      );

    await expect(
      searchAnnictWorksByTitles("tok", ["作品1", "作品2"], fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 200 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("リトライ対象のエラー（5xx・429・通信失敗）はフォールバックせずそのまま投げる", async () => {
    for (const status of [500, 429]) {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response("error", { status }));

      await expect(
        searchAnnictWorksByTitles("tok", ["作品1", "作品2"], fetchMock),
      ).rejects.toMatchObject({ status });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("401 はフォールバックせずそのまま投げる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("unauthorized", { status: 401 }));

    await expect(
      searchAnnictWorksByTitles("tok", ["作品1", "作品2"], fetchMock),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("searchAnnictWorksBySeason", () => {
  function searchPage(
    nodes: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null },
  ): Response {
    return jsonResponse({ data: { searchWorks: { pageInfo, nodes } } });
  }

  function workNode(annictId: number) {
    return {
      id: `node-${annictId}`,
      annictId,
      title: `作品${annictId}`,
      titleKana: null,
      titleEn: null,
      seasonName: "SPRING",
      seasonYear: 2026,
      image: { recommendedImageUrl: `https://img/${annictId}.jpg` },
    };
  }

  it("pageInfo を辿って全ページを取得し平坦化する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        searchPage([workNode(1)], { hasNextPage: true, endCursor: "c1" }),
      )
      .mockResolvedValueOnce(
        searchPage([workNode(2)], { hasNextPage: false, endCursor: null }),
      );

    const result = await searchAnnictWorksBySeason(
      "tok",
      "2026-spring",
      null,
      fetchMock,
    );

    expect(result.works.map((w) => w.annictWorkId)).toEqual([1, 2]);
    expect(result.works[0]?.seasonName).toBe("2026-spring");
    expect(result.hasNextPage).toBe(false);
    expect(result.endCursor).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(fetchMock.mock.calls[0]![1].body);
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(first.variables.seasons).toEqual(["2026-spring"]);
    expect(second.variables.after).toBe("c1");
  });

  it("after を渡すとそのカーソル以降を全ページ取得する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(5)], { hasNextPage: false, endCursor: null }),
      );

    const result = await searchAnnictWorksBySeason(
      "tok",
      "2026-spring",
      "cursorX",
      fetchMock,
    );

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.after).toBe("cursorX");
    expect(result.works.map((w) => w.annictWorkId)).toEqual([5]);
  });

  it("同一 endCursor が再出現したら AnnictApiError(502) で失敗（部分結果を全件扱いしない）", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        searchPage([workNode(1)], { hasNextPage: true, endCursor: "stuck" }),
      );

    await expect(
      searchAnnictWorksBySeason("tok", "2026-spring", null, fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("hasNextPage が true でも endCursor が null なら AnnictApiError(502) で失敗", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: true, endCursor: null }),
      );

    await expect(
      searchAnnictWorksBySeason("tok", "2026-spring", null, fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ページ上限に達したら hasNextPage=true と継続カーソルを返す", async () => {
    let calls = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      calls += 1;
      return searchPage([workNode(calls)], {
        hasNextPage: true,
        endCursor: `c${calls}`,
      });
    });

    const result = await searchAnnictWorksBySeason(
      "tok",
      "2026-spring",
      null,
      fetchMock,
    );

    expect(result.works).toHaveLength(12);
    expect(result.hasNextPage).toBe(true);
    expect(result.endCursor).toBe("c12");
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it("429 はリトライしてページ取得を続行する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    const result = await searchAnnictWorksBySeason(
      "tok",
      "2026-spring",
      null,
      fetchMock,
    );

    expect(result.works.map((w) => w.annictWorkId)).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("searchWorks が null なら空結果を返す", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { searchWorks: null } }));

    const result = await searchAnnictWorksBySeason(
      "tok",
      "2026-spring",
      null,
      fetchMock,
    );

    expect(result.works).toHaveLength(0);
    expect(result.hasNextPage).toBe(false);
  });

  it("年のみの指定はその年の 4 クール分の seasons に展開する（issue #346）", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksBySeason("tok", "2026", null, fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.seasons).toEqual([
      "2026-winter",
      "2026-spring",
      "2026-summer",
      "2026-autumn",
    ]);
  });

  it("季節指定はそのまま 1 要素の seasons にする", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksBySeason("tok", "2026-autumn", null, fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.seasons).toEqual(["2026-autumn"]);
  });

  it("シーズン検索は watchersCount（人気）降順で問い合わせる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        searchPage([workNode(1)], { hasNextPage: false, endCursor: null }),
      );

    await searchAnnictWorksBySeason("tok", "2026-spring", null, fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.query).toContain("field: WATCHERS_COUNT");
    expect(body.query).toContain("direction: DESC");
  });
});

describe("fetchAnnictWorkEpisodes", () => {
  function episodesPage(
    episodes: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null },
  ): Response {
    return jsonResponse({
      data: {
        searchWorks: {
          nodes: [
            {
              annictId: 100,
              episodes: { pageInfo, nodes: episodes },
            },
          ],
        },
      },
    });
  }

  function episodeNode(
    annictId: number,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      id: `Episode-${annictId}`,
      annictId,
      number: annictId,
      numberText: `第${annictId}話`,
      sortNumber: annictId * 10,
      title: `サブタイトル${annictId}`,
      viewerDidTrack: false,
      viewerRecordsCount: 0,
      ...overrides,
    };
  }

  it("話数一覧を整形して返す", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        episodesPage(
          [
            episodeNode(1, { viewerDidTrack: true, viewerRecordsCount: 2 }),
            episodeNode(2),
          ],
          { hasNextPage: false, endCursor: null },
        ),
      );

    const result = await fetchAnnictWorkEpisodes("tok", 100, fetchMock);

    expect(result).toEqual([
      {
        annictEpisodeId: 1,
        nodeId: "Episode-1",
        number: 1,
        numberText: "第1話",
        sortNumber: 10,
        title: "サブタイトル1",
        viewerDidTrack: true,
        viewerRecordsCount: 2,
      },
      {
        annictEpisodeId: 2,
        nodeId: "Episode-2",
        number: 2,
        numberText: "第2話",
        sortNumber: 20,
        title: "サブタイトル2",
        viewerDidTrack: false,
        viewerRecordsCount: 0,
      },
    ]);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.annictIds).toEqual([100]);
    expect(body.query).toContain("SORT_NUMBER");
  });

  it("episodes コネクションを after カーソルで全ページ辿る", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        episodesPage([episodeNode(1)], { hasNextPage: true, endCursor: "e1" }),
      )
      .mockResolvedValueOnce(
        episodesPage([episodeNode(2)], { hasNextPage: false, endCursor: null }),
      );

    const result = await fetchAnnictWorkEpisodes("tok", 100, fetchMock);

    expect(result?.map((e) => e.annictEpisodeId)).toEqual([1, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(second.variables.after).toBe("e1");
  });

  it("作品が見つからなければ null", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ data: { searchWorks: { nodes: [] } } }),
      );

    const result = await fetchAnnictWorkEpisodes("tok", 100, fetchMock);

    expect(result).toBeNull();
  });

  it("壊れたページング（hasNextPage=true だが endCursor=null）は AnnictApiError(502)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        episodesPage([episodeNode(1)], { hasNextPage: true, endCursor: null }),
      );

    await expect(
      fetchAnnictWorkEpisodes("tok", 100, fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 502 });
  });
});

describe("fetchAnnictWorksEpisodeIds", () => {
  it("50 件を超える作品 ID はリクエストを分けて取得する", async () => {
    const requested: number[][] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const ids = (
          JSON.parse(init?.body as string) as {
            variables: { annictIds: number[] };
          }
        ).variables.annictIds;
        requested.push(ids);
        return jsonResponse({
          data: {
            searchWorks: {
              nodes: ids.map((annictId) => ({
                annictId,
                episodes: { pageInfo: { hasNextPage: false }, nodes: [] },
              })),
            },
          },
        });
      },
    );
    const ids = Array.from({ length: 101 }, (_, i) => i + 1);

    const res = await fetchAnnictWorksEpisodeIds("token", ids, fetchMock);

    expect(requested.map((chunk) => chunk.length)).toEqual([50, 50, 1]);
    expect(res.map((w) => w.annictWorkId)).toEqual(ids);
  });

  it("作品 ID が空ならリクエストしない", async () => {
    const fetchMock = vi.fn();
    expect(
      await fetchAnnictWorksEpisodeIds(
        "token",
        [],
        fetchMock as unknown as typeof fetch,
      ),
    ).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("fetchAnnictViewerRecords", () => {
  function recordsPage(
    records: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null },
    viewerAnnictId: number | null = null,
  ): Response {
    return jsonResponse({
      data: {
        viewer: {
          annictId: viewerAnnictId,
          records: { pageInfo, nodes: records },
        },
      },
    });
  }

  function recordNode(
    annictRecordId: number,
    annictEpisodeId: number,
    annictWorkId = 100,
  ) {
    return {
      id: `Record-${annictRecordId}`,
      annictId: annictRecordId,
      createdAt: `2026-10-0${annictRecordId}T10:00:00Z`,
      episode: { annictId: annictEpisodeId },
      work: { annictId: annictWorkId },
    };
  }

  it("フィルタに合う record だけを集めて返す", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        recordsPage(
          [recordNode(1, 10), recordNode(2, 20, 999), recordNode(3, 11)],
          { hasNextPage: false, endCursor: null },
        ),
      );

    const result = await fetchAnnictViewerRecords(
      "tok",
      { filter: (r) => r.annictWorkId === 100, expectedCount: 2 },
      fetchMock,
    );

    expect(result.complete).toBe(true);
    expect(result.records).toEqual([
      {
        annictRecordId: 1,
        recordNodeId: "Record-1",
        createdAt: "2026-10-01T10:00:00Z",
        annictEpisodeId: 10,
        annictWorkId: 100,
      },
      {
        annictRecordId: 3,
        recordNodeId: "Record-3",
        createdAt: "2026-10-03T10:00:00Z",
        annictEpisodeId: 11,
        annictWorkId: 100,
      },
    ]);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.query).toContain("CREATED_AT");
  });

  it("対象件数が集まった時点でページングを打ち切る", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      recordsPage([recordNode(1, 10), recordNode(2, 11)], {
        hasNextPage: true,
        endCursor: "c1",
      }),
    );

    const result = await fetchAnnictViewerRecords(
      "tok",
      { filter: (r) => r.annictEpisodeId === 10, expectedCount: 1 },
      fetchMock,
    );

    expect(result.complete).toBe(true);
    expect(result.records.map((r) => r.annictRecordId)).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("ページ上限で打ち切ったら complete=false を返す", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      recordsPage([recordNode(99, 10, 999)], {
        hasNextPage: true,
        endCursor: `c${Math.random()}`,
      }),
    );

    const result = await fetchAnnictViewerRecords(
      "tok",
      { filter: () => false, expectedCount: 1, maxPages: 3 },
      fetchMock,
    );

    expect(result.complete).toBe(false);
    expect(result.records).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("コネクションを辿り切ったら complete=true（未取得分が無い）", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      recordsPage([recordNode(1, 10)], {
        hasNextPage: false,
        endCursor: null,
      }),
    );

    const result = await fetchAnnictViewerRecords(
      "tok",
      { filter: () => false, expectedCount: 1 },
      fetchMock,
    );

    expect(result.complete).toBe(true);
    expect(result.records).toEqual([]);
  });

  it("トークン所有者の annictId を viewerAnnictId として返す", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        recordsPage([], { hasNextPage: false, endCursor: null }, 555),
      );

    const result = await fetchAnnictViewerRecords(
      "tok",
      { filter: () => false, expectedCount: 1 },
      fetchMock,
    );

    expect(result.viewerAnnictId).toBe(555);
  });
});

describe("createAnnictRecord / deleteAnnictRecord", () => {
  it("createAnnictRecord は episodeId を input に載せて record の情報を返す", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: {
          createRecord: {
            record: {
              id: "Record-7",
              annictId: 7,
              createdAt: "2026-11-01T12:00:00Z",
            },
          },
        },
      }),
    );

    const result = await createAnnictRecord("tok", "Episode-10", fetchMock);

    expect(result).toEqual({
      annictRecordId: 7,
      recordNodeId: "Record-7",
      createdAt: "2026-11-01T12:00:00Z",
    });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.episodeId).toBe("Episode-10");
    expect(body.query).toContain("createRecord");
  });

  it("createAnnictRecord は record が返らなければ AnnictApiError を投げる", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: { createRecord: { record: null } },
      }),
    );

    await expect(
      createAnnictRecord("tok", "Episode-10", fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError" });
  });

  it("deleteAnnictRecord は recordId を input に載せる", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: { deleteRecord: { clientMutationId: null } },
      }),
    );

    await deleteAnnictRecord("tok", "Record-7", fetchMock);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.recordId).toBe("Record-7");
    expect(body.query).toContain("deleteRecord");
  });

  it("deleteAnnictRecord は deleteRecord が null なら AnnictApiError を投げる", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: { deleteRecord: null },
      }),
    );

    await expect(
      deleteAnnictRecord("tok", "Record-7", fetchMock),
    ).rejects.toMatchObject({ name: "AnnictApiError", status: 502 });
  });
});

describe("fetchAnnictEpisodeByAnnictId", () => {
  it("annictId から話の Node ID・所属作品・記録状況を返す", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        data: {
          searchEpisodes: {
            nodes: [
              {
                id: "Episode-10",
                annictId: 10,
                viewerDidTrack: true,
                viewerRecordsCount: 2,
                work: { annictId: 100 },
              },
            ],
          },
        },
      }),
    );

    const result = await fetchAnnictEpisodeByAnnictId("tok", 10, fetchMock);

    expect(result).toEqual({
      annictEpisodeId: 10,
      nodeId: "Episode-10",
      annictWorkId: 100,
      viewerDidTrack: true,
      viewerRecordsCount: 2,
    });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables.annictIds).toEqual([10]);
  });

  it("見つからなければ null", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ data: { searchEpisodes: { nodes: [] } } }),
      );

    const result = await fetchAnnictEpisodeByAnnictId("tok", 10, fetchMock);

    expect(result).toBeNull();
  });
});

describe("expandSeasonQuery", () => {
  it("4 桁の年は冬・春・夏・秋の 4 要素に展開する", () => {
    expect(expandSeasonQuery("2026")).toEqual([
      "2026-winter",
      "2026-spring",
      "2026-summer",
      "2026-autumn",
    ]);
  });

  it("季節付きの文字列はそのまま 1 要素で返す", () => {
    expect(expandSeasonQuery("2026-spring")).toEqual(["2026-spring"]);
    expect(expandSeasonQuery("1999-autumn")).toEqual(["1999-autumn"]);
  });
});

describe("isPersistableState", () => {
  it("D1 保存可能な 5 値は true", () => {
    for (const s of [
      "WATCHING",
      "WATCHED",
      "ON_HOLD",
      "STOP_WATCHING",
      "WANNA_WATCH",
    ]) {
      expect(isPersistableState(s)).toBe(true);
    }
  });

  it("NO_STATE / null / 未知の値は false", () => {
    expect(isPersistableState("NO_STATE")).toBe(false);
    expect(isPersistableState(null)).toBe(false);
    expect(isPersistableState(undefined)).toBe(false);
    expect(isPersistableState("FOO")).toBe(false);
  });

  it("ANNICT_ALL_STATUS_STATES は NO_STATE を含む", () => {
    expect(ANNICT_ALL_STATUS_STATES).toContain("NO_STATE");
  });
});

describe("fetchAnnictWorkDetail のスタッフ役職", () => {
  const ROLE_OTHER_NULL = {
    message: "Cannot return null for non-nullable field Staff.roleOther",
  };

  function workDetailBody(errors?: { message: string }[]) {
    return {
      data: {
        searchWorks: {
          nodes: [
            {
              id: "node-8632",
              annictId: 8632,
              malAnimeId: null,
              title: "幼女戦記Ⅱ",
              titleKana: null,
              titleEn: null,
              titleRo: null,
              seasonName: null,
              seasonYear: null,
              media: "TV",
              episodesCount: 12,
              noEpisodes: false,
              watchersCount: 1,
              reviewsCount: 0,
              satisfactionRate: null,
              officialSiteUrl: null,
              officialSiteUrlEn: null,
              wikipediaUrl: null,
              wikipediaUrlEn: null,
              twitterUsername: null,
              twitterHashtag: null,
              image: null,
              staffs: {
                nodes: [
                  {
                    annictId: 1,
                    name: "監督の人",
                    roleText: "監督",
                    sortNumber: 1,
                    resource: { __typename: "Person", annictId: 11 },
                  },
                  {
                    annictId: 2,
                    name: "その他の人",
                    roleText: "その他",
                    sortNumber: 2,
                    resource: { __typename: "Person", annictId: 12 },
                  },
                ],
              },
              staffRoleOthers: {
                nodes: [
                  null,
                  { annictId: 2, roleOther: "サブキャラクターデザイン" },
                ],
              },
              casts: { nodes: [] },
            },
          ],
        },
      },
      ...(errors ? { errors } : {}),
    };
  }

  it("roleOther が null のスタッフがいても、作品詳細とスタッフ一覧を返す", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(workDetailBody([ROLE_OTHER_NULL])),
    ) as unknown as typeof fetch;

    const detail = await fetchAnnictWorkDetail("token", 8632, fetchImpl);

    expect(detail?.title).toBe("幼女戦記Ⅱ");
    expect(detail?.staffs.map((s) => [s.name, s.role])).toEqual([
      ["監督の人", "監督"],
      ["その他の人", "サブキャラクターデザイン"],
    ]);
  });

  it("roleOther 以外のエラーは従来どおり例外にする", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        workDetailBody([ROLE_OTHER_NULL, { message: "Something else" }]),
      ),
    ) as unknown as typeof fetch;

    await expect(
      fetchAnnictWorkDetail("token", 8632, fetchImpl),
    ).rejects.toBeInstanceOf(AnnictApiError);
  });

  it("一覧の staffs には roleOther を問い合わせない", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(workDetailBody()),
    ) as unknown as typeof fetch;

    await fetchAnnictWorkDetail("token", 8632, fetchImpl);

    const body = JSON.parse(
      (vi.mocked(fetchImpl).mock.calls[0]![1] as RequestInit).body as string,
    ) as { query: string };
    const staffsBlock = body.query.match(
      /\n\s*staffs\(.*?\)\s*\{([\s\S]*?)\n\s*staffRoleOthers/,
    )?.[1];
    expect(staffsBlock).toBeDefined();
    expect(staffsBlock).not.toContain("roleOther");
  });
});

describe("fetchAnnictSeasonWatchingProgress", () => {
  it("指定シーズンで視聴中の作品ごとに視聴話数と全話数を集計し、100 話以下は追加リクエストしない", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: {
          viewer: {
            libraryEntries: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  work: {
                    annictId: 10,
                    episodesCount: 12,
                    noEpisodes: false,
                    episodes: {
                      pageInfo: { hasNextPage: false, endCursor: "ep-3" },
                      nodes: [
                        { viewerDidTrack: true },
                        { viewerDidTrack: true },
                        { viewerDidTrack: false },
                      ],
                    },
                  },
                },
                {
                  work: {
                    annictId: 20,
                    episodesCount: 1,
                    noEpisodes: true,
                    episodes: {
                      pageInfo: { hasNextPage: false, endCursor: null },
                      nodes: [],
                    },
                  },
                },
              ],
            },
          },
        },
      }),
    ) as unknown as typeof fetch;

    const items = await fetchAnnictSeasonWatchingProgress(
      "tok",
      "2026-autumn",
      fetchMock,
    );

    expect(items).toEqual([
      { annictWorkId: 10, watchedEpisodesCount: 2, episodesCount: 12 },
      { annictWorkId: 20, watchedEpisodesCount: 0, episodesCount: 0 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (vi.mocked(fetchMock).mock.calls[0]![1] as RequestInit).body as string,
    ) as { variables: { seasons: string[]; after: string | null } };
    expect(body.variables).toEqual({
      seasons: ["2026-autumn"],
      after: null,
    });
  });

  it("ページングが続くときはカーソルを辿って結合する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: true, endCursor: "c1" },
                nodes: [
                  {
                    work: {
                      annictId: 1,
                      episodesCount: 12,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: false, endCursor: "ep-1" },
                        nodes: [{ viewerDidTrack: true }],
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 2,
                      episodesCount: 24,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: false, endCursor: "ep-2" },
                        nodes: [
                          { viewerDidTrack: true },
                          { viewerDidTrack: true },
                        ],
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      ) as unknown as typeof fetch;

    const items = await fetchAnnictSeasonWatchingProgress(
      "tok",
      "2026-autumn",
      fetchMock,
    );

    expect(items).toEqual([
      { annictWorkId: 1, watchedEpisodesCount: 1, episodesCount: 12 },
      { annictWorkId: 2, watchedEpisodesCount: 2, episodesCount: 24 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("100 話を超える作品だけ続きのエピソードを追加取得して視聴話数を合算する", async () => {
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 10,
                      episodesCount: 12,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: false, endCursor: "s-12" },
                        nodes: tracked(5),
                      },
                    },
                  },
                  {
                    work: {
                      annictId: 20,
                      episodesCount: 250,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "ep-100" },
                        nodes: tracked(100),
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: 20,
                  episodes: {
                    pageInfo: { hasNextPage: true, endCursor: "ep-200" },
                    nodes: tracked(100),
                  },
                },
              ],
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: 20,
                  episodes: {
                    pageInfo: { hasNextPage: false, endCursor: "ep-250" },
                    nodes: [
                      ...tracked(15),
                      { viewerDidTrack: false },
                      { viewerDidTrack: false },
                    ],
                  },
                },
              ],
            },
          },
        }),
      ) as unknown as typeof fetch;

    const items = await fetchAnnictSeasonWatchingProgress(
      "tok",
      "2026-autumn",
      fetchMock,
    );

    expect(items).toEqual([
      { annictWorkId: 10, watchedEpisodesCount: 5, episodesCount: 12 },
      { annictWorkId: 20, watchedEpisodesCount: 215, episodesCount: 250 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const secondBody = JSON.parse(
      (vi.mocked(fetchMock).mock.calls[1]![1] as RequestInit).body as string,
    ) as { variables: { annictIds: number[]; after: string } };
    expect(secondBody.variables).toEqual({
      annictIds: [20],
      after: "ep-100",
    });
    const thirdBody = JSON.parse(
      (vi.mocked(fetchMock).mock.calls[2]![1] as RequestInit).body as string,
    ) as { variables: { annictIds: number[]; after: string } };
    expect(thirdBody.variables).toEqual({
      annictIds: [20],
      after: "ep-200",
    });
  });

  it("サブリクエスト予算の上限に達したら追加取得を打ち切り、取得できたページまでの数で返す", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 100,
                      episodesCount: 350,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "a-100" },
                        nodes: tracked(100),
                      },
                    },
                  },
                  {
                    work: {
                      annictId: 200,
                      episodesCount: 150,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "b-100" },
                        nodes: tracked(100),
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: 100,
                  episodes: {
                    pageInfo: { hasNextPage: true, endCursor: "a-200" },
                    nodes: tracked(80),
                  },
                },
              ],
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: 200,
                  episodes: {
                    pageInfo: { hasNextPage: false, endCursor: "b-150" },
                    nodes: tracked(20),
                  },
                },
              ],
            },
          },
        }),
      ) as unknown as typeof fetch;

    try {
      const items = await fetchAnnictSeasonWatchingProgress(
        "tok",
        "2026-autumn",
        fetchMock,
        { subrequestBudget: 3 },
      );

      expect(items).toEqual([
        { annictWorkId: 100, watchedEpisodesCount: 180, episodesCount: 350 },
        { annictWorkId: 200, watchedEpisodesCount: 120, episodesCount: 150 },
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(warnSpy.mock.calls[0]![0] as string)).toEqual({
        level: "warn",
        event: "season_watching_progress_budget_exhausted",
        season: "2026-autumn",
        budget: 3,
        remainingWorks: 1,
      });
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("残予算がなければ追加取得を行わず 100 話までの数で返す", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        data: {
          viewer: {
            libraryEntries: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [
                {
                  work: {
                    annictId: 100,
                    episodesCount: 200,
                    noEpisodes: false,
                    episodes: {
                      pageInfo: { hasNextPage: true, endCursor: "a-100" },
                      nodes: tracked(100),
                    },
                  },
                },
              ],
            },
          },
        },
      }),
    ) as unknown as typeof fetch;

    try {
      const items = await fetchAnnictSeasonWatchingProgress(
        "tok",
        "2026-autumn",
        fetchMock,
        { subrequestBudget: 1 },
      );

      expect(items).toEqual([
        { annictWorkId: 100, watchedEpisodesCount: 100, episodesCount: 200 },
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("追加取得中に Workers のサブリクエスト上限エラーが出たら取得済みページまでの数で返す", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 100,
                      episodesCount: 200,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "a-100" },
                        nodes: tracked(100),
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockRejectedValueOnce(
        new Error("Too many subrequests"),
      ) as unknown as typeof fetch;

    try {
      const items = await fetchAnnictSeasonWatchingProgress(
        "tok",
        "2026-autumn",
        fetchMock,
      );

      expect(items).toEqual([
        { annictWorkId: 100, watchedEpisodesCount: 100, episodesCount: 200 },
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("追加取得のリトライで予算が尽きたら取得済みページまでの数で返す", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 100,
                      episodesCount: 200,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "a-100" },
                        nodes: tracked(100),
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response("upstream error", { status: 502 }),
      ) as unknown as typeof fetch;

    try {
      const items = await fetchAnnictSeasonWatchingProgress(
        "tok",
        "2026-autumn",
        fetchMock,
        { subrequestBudget: 2, retryOptions: { sleep: async () => {} } },
      );

      expect(items).toEqual([
        { annictWorkId: 100, watchedEpisodesCount: 100, episodesCount: 200 },
      ]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("追加取得で同じカーソルが返ったら無限ループせず打ち切る", async () => {
    const tracked = (count: number) =>
      Array.from({ length: count }, () => ({ viewerDidTrack: true }));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            viewer: {
              libraryEntries: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  {
                    work: {
                      annictId: 100,
                      episodesCount: 300,
                      noEpisodes: false,
                      episodes: {
                        pageInfo: { hasNextPage: true, endCursor: "dup" },
                        nodes: tracked(100),
                      },
                    },
                  },
                ],
              },
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            searchWorks: {
              nodes: [
                {
                  annictId: 100,
                  episodes: {
                    pageInfo: { hasNextPage: true, endCursor: "dup" },
                    nodes: tracked(5),
                  },
                },
              ],
            },
          },
        }),
      ) as unknown as typeof fetch;

    const items = await fetchAnnictSeasonWatchingProgress(
      "tok",
      "2026-autumn",
      fetchMock,
    );

    expect(items).toEqual([
      { annictWorkId: 100, watchedEpisodesCount: 105, episodesCount: 300 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
