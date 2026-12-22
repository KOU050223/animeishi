/**
 * E2E 用の Annict スタブ（issue #1047、docs/development/golden-routes.md）。
 *
 * E2E のアプリは認可画面を飛ばして ANNICT_STUB_CODE を送ってくる。
 * ローカル（ENVIRONMENT 未設定）でこのコードか、それと交換した ANNICT_STUB_TOKEN が
 * 使われたリクエストだけを固定データで返し、それ以外は本物の Annict に流す。
 * コードに `:<名前>` を付けると別の Annict アカウントとして扱い、記録を分けて持つ
 * （E2E が UI を通さずに作る相手ユーザー用。アプリは付けない）。
 * フラグで切り替えないのは、E2E が他の worktree の起動済み API を使い回すため。
 */

import { currentAnnictSeason } from "./seasons";

export const ANNICT_STUB_CODE = "e2e-annict-stub-code";
export const ANNICT_STUB_TOKEN = "e2e-annict-stub-token";
export const ANNICT_STUB_USER_ID = 990001;

export function isAnnictStubAllowed(env: { ENVIRONMENT?: string }): boolean {
  return env.ENVIRONMENT === undefined;
}

let stubAllowed = false;

export function setAnnictStubAllowed(allowed: boolean): void {
  stubAllowed = allowed;
}

function isStubCredential(value: string | null, base: string): boolean {
  return value === base || (value?.startsWith(`${base}:`) ?? false);
}

function stubCode(init: RequestInit): string | null {
  return typeof init.body === "string"
    ? new URLSearchParams(init.body).get("code")
    : null;
}

function stubToken(init: RequestInit): string | null {
  const auth = new Headers(init.headers).get("Authorization");
  return auth?.startsWith("Bearer ") ? auth.slice("Bearer ".length) : null;
}

export function isAnnictStubRequest(init: RequestInit): boolean {
  if (!stubAllowed) return false;
  return (
    isStubCredential(stubToken(init), ANNICT_STUB_TOKEN) ||
    isStubCredential(stubCode(init), ANNICT_STUB_CODE)
  );
}

const STUB_IMAGE = {
  internalUrl: null,
  recommendedImageUrl: null,
  facebookOgImageUrl: null,
  twitterBiggerAvatarUrl: null,
  twitterAvatarUrl: null,
  twitterNormalAvatarUrl: null,
  twitterMiniAvatarUrl: null,
};

/**
 * 連携後に取り込まれる視聴記録。E2E はこのタイトルが出ることを確かめる。
 * 同期で D1 の作品カタログにも入り、オンボーディングの推し作品候補（3 つ選ぶ）になるので 3 作品以上置く
 */
export const ANNICT_STUB_LIBRARY = [
  {
    state: "WATCHED",
    work: {
      id: "V29yay0xMDA4MQ==",
      annictId: 10081,
      malAnimeId: null,
      title: "E2E スタブ作品（視聴済み）",
      titleKana: "いーつーいー すたぶさくひん しちょうずみ",
      titleEn: "",
      seasonName: "SPRING",
      seasonYear: 2024,
      watchersCount: 1,
      image: STUB_IMAGE,
    },
  },
  {
    state: "WATCHING",
    work: {
      id: "V29yay0xMDA4Mg==",
      annictId: 10082,
      malAnimeId: null,
      title: "E2E スタブ作品（視聴中）",
      titleKana: "いーつーいー すたぶさくひん しちょうちゅう",
      titleEn: "",
      watchersCount: 1,
      image: STUB_IMAGE,
    },
  },
  {
    state: "WANNA_WATCH",
    work: {
      id: "V29yay0xMDA4NA==",
      annictId: 10084,
      malAnimeId: null,
      title: "E2E スタブ作品（見たい）",
      titleKana: "いーつーいー すたぶさくひん みたい",
      titleEn: "",
      seasonName: "SUMMER",
      seasonYear: 2025,
      watchersCount: 1,
      image: STUB_IMAGE,
    },
  },
] as const;

/** 記録の無い作品。ゴールデンルート G3 が検索して登録する */
export const ANNICT_STUB_UNRECORDED_WORK = {
  id: "V29yay0xMDA4Mw==",
  annictId: 10083,
  malAnimeId: null,
  title: "E2E スタブ作品（未記録）",
  titleKana: "いーつーいー すたぶさくひん みきろく",
  titleEn: "",
  watchersCount: 1,
  image: STUB_IMAGE,
} as const;

/** 記録の無い作品。G4 では交換相手だけがこれを視聴中にし、「相手だけのアニメ」として出す */
const ANNICT_STUB_PARTNER_ONLY_WORK = {
  id: "V29yay0xMDA4NQ==",
  annictId: 10085,
  malAnimeId: null,
  title: "E2E スタブ作品（相手だけ）",
  titleKana: "いーつーいー すたぶさくひん あいてだけ",
  titleEn: "",
  watchersCount: 1,
  image: STUB_IMAGE,
} as const;

/**
 * シーズンを書いていない作品は今期の作品にする。固定の季節にすると、季節が変わった日から
 * ホームの今期一覧や共通点（今期どちらも見ている作品）に出なくなり E2E が落ちる。
 * モジュール読み込み時に計算しないのは、Workers ではその時点の Date が実時刻を返さないため
 */
function stubCatalog() {
  const [year = "", season = ""] = currentAnnictSeason().split("-");
  const currentSeason = {
    seasonName: season.toUpperCase(),
    seasonYear: Number(year),
  };
  return [
    ...ANNICT_STUB_LIBRARY.map(({ work }) => work),
    ANNICT_STUB_UNRECORDED_WORK,
    ANNICT_STUB_PARTNER_ONLY_WORK,
  ].map((work) => ({ ...currentSeason, ...work, media: "TV" }));
}

type StubWork = ReturnType<typeof stubCatalog>[number];

function searchWorks(match: (work: StubWork) => boolean) {
  return {
    searchWorks: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: stubCatalog().filter(match),
    },
  };
}

function byTitles(variables: Record<string, unknown>) {
  const titles = (variables.titles as string[] | undefined) ?? [];
  return searchWorks((work) =>
    titles.some(
      (title) => work.title.includes(title) || work.titleKana.includes(title),
    ),
  );
}

function byAnnictIds(variables: Record<string, unknown>) {
  const ids = new Set((variables.annictIds as number[] | undefined) ?? []);
  return searchWorks((work) => ids.has(work.annictId));
}

/**
 * UpdateStatus で変えた記録をトークン（Annict アカウント）ごとに持つ。一覧 API は Annict の
 * ライブラリから状態を取り直すので、覚えておかないと登録した記録が画面から消える。
 * isolate の寿命だけ残る。アプリの利用者は皆同じトークンになるので、連携（コードの交換）の
 * たびに消し、途中で止まった前の E2E の記録を次の利用者が引き継がないようにする。
 */
const stateOverrides = new Map<string, Map<number, string>>();

export function resetAnnictStubState(): void {
  stateOverrides.clear();
}

function overridesFor(token: string): Map<number, string> {
  let overrides = stateOverrides.get(token);
  if (!overrides) {
    overrides = new Map();
    stateOverrides.set(token, overrides);
  }
  return overrides;
}

function annictIdFromNodeId(nodeId: string): number | null {
  const match = /^Work-(\d+)$/.exec(atob(nodeId));
  return match ? Number(match[1]) : null;
}

function currentLibrary(token: string) {
  const overrides = overridesFor(token);
  return stubCatalog().flatMap((work) => {
    const base = ANNICT_STUB_LIBRARY.find(
      (entry) => entry.work.annictId === work.annictId,
    )?.state;
    const state = overrides.get(work.annictId) ?? base;
    return state && state !== "NO_STATE" ? [{ state, work }] : [];
  });
}

class StubFixtureError extends Error {}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type GraphQLRequest = {
  operation: string | null;
  variables: Record<string, unknown>;
};

function parseGraphQLRequest(body: RequestInit["body"]): GraphQLRequest {
  if (typeof body !== "string") return { operation: null, variables: {} };
  try {
    const { query, variables } = JSON.parse(body) as {
      query?: string;
      variables?: Record<string, unknown>;
    };
    return {
      operation: /\b(?:query|mutation)\s+(\w+)/.exec(query ?? "")?.[1] ?? null,
      variables: variables ?? {},
    };
  } catch {
    return { operation: null, variables: {} };
  }
}

const EMPTY_LIBRARY_ENTRIES = {
  pageInfo: { hasNextPage: false, endCursor: null },
  nodes: [],
};

const GRAPHQL_FIXTURES: Record<
  string,
  (variables: Record<string, unknown>, token: string) => unknown
> = {
  SearchWorksByTitle: byTitles,
  SearchWorksByTitleRelevance: byTitles,
  SearchWorkNodeId: byAnnictIds,
  SearchWorksByAnnictIds: byAnnictIds,
  UpdateStatus: (variables, token) => {
    const workId = String(variables.workId);
    const annictId = annictIdFromNodeId(workId);
    // 一覧に出せない作品の更新を成功にすると、API は記録を保存したのに次の同期で消える
    if (
      annictId === null ||
      !stubCatalog().some((work) => work.annictId === annictId)
    ) {
      throw new StubFixtureError(`Annict stub has no work ${workId}`);
    }
    overridesFor(token).set(annictId, String(variables.state));
    return { updateStatus: { clientMutationId: null } };
  },
  SeasonWatchingProgress: () => ({
    viewer: { libraryEntries: EMPTY_LIBRARY_ENTRIES },
  }),
  WorksViewerStatus: (variables, token) => {
    const ids = new Set((variables.annictIds as number[] | undefined) ?? []);
    return {
      searchWorks: {
        nodes: currentLibrary(token)
          .filter(({ work }) => ids.has(work.annictId))
          .map(({ state, work }) => ({
            annictId: work.annictId,
            viewerStatusState: state,
          })),
      },
    };
  },
  MyLibrary: (_variables, token) => ({
    viewer: {
      libraryEntries: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: currentLibrary(token).map(({ state, work }) => ({
          status: { state },
          work,
        })),
      },
    },
  }),
};

export async function annictStubFetch(
  input: string,
  init: RequestInit,
): Promise<Response> {
  const { pathname } = new URL(input);
  if (pathname === "/oauth/token") {
    const account = stubCode(init)?.slice(ANNICT_STUB_CODE.length) ?? "";
    const token = `${ANNICT_STUB_TOKEN}${account}`;
    stateOverrides.delete(token);
    return json({
      access_token: token,
      token_type: "Bearer",
      scope: "read write",
      created_at: 0,
    });
  }
  if (pathname === "/oauth/token/info") {
    return json({
      resource_owner_id: ANNICT_STUB_USER_ID,
      scope: ["read", "write"],
      expires_in: null,
      created_at: 0,
    });
  }
  if (pathname === "/graphql") {
    const { operation, variables } = parseGraphQLRequest(init.body);
    const fixture = operation ? GRAPHQL_FIXTURES[operation] : undefined;
    // 足りない固定データは黙って空を返さず、E2E が落ちて気づけるようにする。
    // GraphQL のエラーとして返すと、この文言がそのまま AnnictApiError の message になる
    if (!fixture) {
      return json({
        errors: [{ message: `Annict stub has no fixture for ${operation}` }],
      });
    }
    try {
      return json({ data: fixture(variables, stubToken(init) ?? "") });
    } catch (err) {
      if (!(err instanceof StubFixtureError)) throw err;
      return json({ errors: [{ message: err.message }] });
    }
  }
  return json({ error: `Annict stub has no route for ${pathname}` }, 501);
}
