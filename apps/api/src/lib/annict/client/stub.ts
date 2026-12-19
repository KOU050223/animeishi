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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function graphQLOperationName(body: RequestInit["body"]): string | null {
  if (typeof body !== "string") return null;
  try {
    const { query } = JSON.parse(body) as { query?: string };
    return /\b(?:query|mutation)\s+(\w+)/.exec(query ?? "")?.[1] ?? null;
  } catch {
    return null;
  }
}

const GRAPHQL_FIXTURES: Record<string, () => unknown> = {
  MyLibrary: () => ({
    viewer: {
      libraryEntries: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: ANNICT_STUB_LIBRARY.map(({ state, work }) => ({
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
    const operation = graphQLOperationName(init.body);
    const fixture = operation ? GRAPHQL_FIXTURES[operation] : undefined;
    if (fixture) return json({ data: fixture() });
    // 足りない固定データは黙って空を返さず、E2E が落ちて気づけるようにする。
    // GraphQL のエラーとして返すと、この文言がそのまま AnnictApiError の message になる
    return json({
      errors: [{ message: `Annict stub has no fixture for ${operation}` }],
    });
  }
  return json({ error: `Annict stub has no route for ${pathname}` }, 501);
}
