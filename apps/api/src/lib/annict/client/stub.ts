/**
 * E2E 用の Annict スタブ（issue #1047、docs/development/golden-routes.md）。
 *
 * E2E のアプリは認可画面を飛ばして ANNICT_STUB_CODE を送ってくる。
 * ローカル（ENVIRONMENT 未設定）でこのコードか、それと交換した ANNICT_STUB_TOKEN が
 * 使われたリクエストだけを固定データで返し、それ以外は本物の Annict に流す。
 * フラグで切り替えないのは、E2E が他の worktree の起動済み API を使い回すため。
 */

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

export function isAnnictStubRequest(init: RequestInit): boolean {
  if (!stubAllowed) return false;
  const auth = new Headers(init.headers).get("Authorization");
  if (auth === `Bearer ${ANNICT_STUB_TOKEN}`) return true;
  return (
    typeof init.body === "string" &&
    new URLSearchParams(init.body).get("code") === ANNICT_STUB_CODE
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

/** 連携後に取り込まれる視聴記録。E2E はこのタイトルが出ることを確かめる */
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
      seasonName: "AUTUMN",
      seasonYear: 2026,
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
  seasonName: "AUTUMN",
  seasonYear: 2026,
  watchersCount: 1,
  image: STUB_IMAGE,
} as const;

const STUB_CATALOG = [
  ...ANNICT_STUB_LIBRARY.map(({ work }) => work),
  ANNICT_STUB_UNRECORDED_WORK,
].map((work) => ({ ...work, media: "TV" }));

function searchWorks(match: (work: (typeof STUB_CATALOG)[number]) => boolean) {
  return {
    searchWorks: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: STUB_CATALOG.filter(match),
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
 * UpdateStatus で変えた記録。一覧 API は Annict のライブラリから状態を取り直すので、
 * 覚えておかないと登録した記録が画面から消える。isolate の寿命だけ残り、利用者を区別しない
 * （E2E は 1 本ずつ回し、登録した記録はフローの最後に外す）。
 */
const stateOverrides = new Map<number, string>();

export function resetAnnictStubState(): void {
  stateOverrides.clear();
}

function annictIdFromNodeId(nodeId: string): number | null {
  const match = /^Work-(\d+)$/.exec(atob(nodeId));
  return match ? Number(match[1]) : null;
}

function currentLibrary() {
  return STUB_CATALOG.flatMap((work) => {
    const base = ANNICT_STUB_LIBRARY.find(
      (entry) => entry.work.annictId === work.annictId,
    )?.state;
    const state = stateOverrides.get(work.annictId) ?? base;
    return state && state !== "NO_STATE" ? [{ state, work }] : [];
  });
}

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
  (variables: Record<string, unknown>) => unknown
> = {
  SearchWorksByTitle: byTitles,
  SearchWorksByTitleRelevance: byTitles,
  SearchWorkNodeId: byAnnictIds,
  SearchWorksByAnnictIds: byAnnictIds,
  UpdateStatus: (variables) => {
    const annictId = annictIdFromNodeId(String(variables.workId));
    if (annictId !== null)
      stateOverrides.set(annictId, String(variables.state));
    return { updateStatus: { clientMutationId: null } };
  },
  SeasonWatchingProgress: () => ({
    viewer: { libraryEntries: EMPTY_LIBRARY_ENTRIES },
  }),
  WorksViewerStatus: (variables) => {
    const ids = new Set((variables.annictIds as number[] | undefined) ?? []);
    return {
      searchWorks: {
        nodes: currentLibrary()
          .filter(({ work }) => ids.has(work.annictId))
          .map(({ state, work }) => ({
            annictId: work.annictId,
            viewerStatusState: state,
          })),
      },
    };
  },
  MyLibrary: () => ({
    viewer: {
      libraryEntries: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: currentLibrary().map(({ state, work }) => ({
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
    return json({
      access_token: ANNICT_STUB_TOKEN,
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
    if (fixture) return json({ data: fixture(variables) });
    // 足りない固定データは黙って空を返さず、E2E が落ちて気づけるようにする。
    // GraphQL のエラーとして返すと、この文言がそのまま AnnictApiError の message になる
    return json({
      errors: [{ message: `Annict stub has no fixture for ${operation}` }],
    });
  }
  return json({ error: `Annict stub has no route for ${pathname}` }, 501);
}
