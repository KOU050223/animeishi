import { validateHandle } from "@animeishi/shared";
import { appleAppSiteAssociation } from "./appleAppSiteAssociation";
import {
  type SecurityHeadersEnv,
  withSecurityHeaders,
} from "./securityHeaders";

type Env = SecurityHeadersEnv & {
  ASSETS: Fetcher;
  API_ORIGIN: string;
  API?: Fetcher;
  /**
   * "true" なら env.API があっても Service Binding を使わず API_ORIGIN への
   * 通常 fetch で転送する。PR プレビューは animeishi-web-production の
   * エイリアスとして発行されるため production の binding が継承されるが、
   * 転送先は PR の API プレビュー（binding はデプロイ済み Worker にしか
   * 届かず versions upload のバージョンは対象にできない）にしたいので、
   * preview-web.yml がこの var と API_ORIGIN を --var で注入する。
   * この fetch 経路が動くには、upload されたバージョンの compat flags に
   * global_fetch_strictly_public が必要: 同一 *.workers.dev サブドメインへの
   * fetch は Cloudflare 内部でルーティングされ、バージョンエイリアス名は
   * Worker 名として解決できず "Page not found" になるため（issue #762）。
   * preview-web.yml が --compatibility-flags で注入する。
   */
  SHARE_FORWARD_VIA_FETCH?: string;
};

function isSharePath(pathname: string): boolean {
  return pathname === "/share" || pathname.startsWith("/share/");
}

function hasClerkSession(request: Request): boolean {
  const cookies = request.headers.get("cookie")?.split(";") ?? [];
  const values = new Map(
    cookies.map((part) => {
      const [name, ...rest] = part.trim().split("=");
      return [name, rest.join("=")] as const;
    }),
  );
  const clientUat = values.get("__client_uat");
  if (clientUat === "0") return false;
  return Boolean(values.get("__session") || clientUat);
}

function isUserProfilePath(pathname: string): boolean {
  return /^\/user\/[^/]+\/?$/.test(pathname);
}

function handleFromProfilePath(pathname: string): string | null {
  const segment = pathname.replace(/^\//, "").replace(/\/$/, "");
  if (segment.includes("/")) return null;
  try {
    const handle = decodeURIComponent(segment);
    return validateHandle(handle).ok ? handle : null;
  } catch {
    return null;
  }
}

/**
 * OGP・検索目的で HTML を読みに来る既知の bot。SPA は JS なしでは
 * ユーザー固有のメタを返せないため、これらの UA には API の OGP HTML を
 * 返す。網羅はベストエフォート（未収録 bot は SPA が返るだけで悪化しない）。
 * bot 固有のトークンだけを使う。「line」「slack」「pinterest」のような
 * アプリ名そのままの部分一致だと、そのアプリ内ブラウザで開いた実ユーザーも
 * 静的 HTML に流されて操作できなくなるため（LINE 内ブラウザは "Line/x.y"、
 * リンク展開 bot は "Linepoker" のように UA が分かれている）。
 */
const CRAWLER_UA_TOKENS = [
  "googlebot",
  "google-inspectiontool",
  "bingbot",
  "slurp",
  "duckduckbot",
  "baiduspider",
  "yandex",
  "applebot",
  "twitterbot",
  "facebookexternalhit",
  "facebot",
  "linkedinbot",
  "discordbot",
  "slackbot",
  "slack-imgproxy",
  "telegrambot",
  "whatsapp",
  "linepoker",
  "pinterestbot",
  "hatena",
  "mastodon",
  "misskey",
  "bluesky",
  "embedly",
  "redditbot",
  // AI 検索がページを引用するときのクローラ。学習用クローラ（GPTBot・ClaudeBot 等）は
  // 引用元として表示されないため入れない。
  "oai-searchbot",
  "chatgpt-user",
  "perplexitybot",
  "perplexity-user",
  "claude-searchbot",
  "claude-user",
];

function isCrawler(request: Request): boolean {
  const ua = (request.headers.get("user-agent") ?? "").toLowerCase();
  return CRAWLER_UA_TOKENS.some((token) => ua.includes(token));
}

function addNoindex(html: string): string {
  return html.replace(
    "</head>",
    '  <meta name="robots" content="noindex" />\n</head>',
  );
}

const SEASON_PAGE_PATH_RE = /^\/season\/\d{4}-(winter|spring|summer|autumn)$/;

/**
 * ビルド時生成（SSG）されたシーズンページかどうかを HTML の canonical で判定する。
 * 生成されていない過去シーズン等は ASSETS が SPA シェル（index.html）へ
 * フォールバックするため canonical が無く、noindex 付与の対象に残る。
 */
function isPrerenderedSeasonHtml(pathname: string, html: string): boolean {
  if (!SEASON_PAGE_PATH_RE.test(pathname)) return false;
  const canonicalUrl = `https://animeishi.uomi.dev${pathname}`;
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  return linkTags.some(
    (tag) =>
      /\brel=["']canonical["']/i.test(tag) &&
      tag.includes(`href="${canonicalUrl}"`),
  );
}

function withVary(res: Response, value: string): Response {
  const headers = new Headers(res.headers);
  const vary = new Set(
    (headers.get("vary") ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  vary.add(value.toLowerCase());
  headers.set("vary", [...vary].join(", "));
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function forwardToApi(
  request: Request,
  url: URL,
  env: Env,
  { crawler }: { crawler: boolean },
): Promise<Response> {
  const origin = new URL(env.API_ORIGIN);
  // host だけ書き換えるとポートが残る（localhost:8899 → api.example:8899
  // になり接続が張る）。hostname / port を分けてオリジンごと置き換える。
  url.protocol = origin.protocol;
  url.hostname = origin.hostname;
  url.port = origin.port;
  // 元リクエストの host ヘッダを引き継ぐと、公開 fetch で転送するときに
  // Cloudflare が host の zone（＝この Web Worker 自身）へルーティングして
  // /share/* が無限ループする。転送先の host は URL から決まるため除去する。
  // （hop-by-hop ヘッダも透過プロキシとして渡すべきでないので一緒に落とす）
  const headers = new Headers(request.headers);
  for (const name of [
    "host",
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
  ]) {
    headers.delete(name);
  }
  if (crawler) {
    headers.set("accept", "text/html");
    headers.delete("cookie");
    headers.delete("authorization");
  }
  const forwarded = new Request(url, {
    method: request.method,
    headers,
    body: request.body,
  });
  if (env.API && env.SHARE_FORWARD_VIA_FETCH !== "true") {
    return env.API.fetch(forwarded);
  }
  return fetch(forwarded);
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (pathname === "/.well-known/apple-app-site-association") {
    // Apple は拡張子なし・リダイレクトなし・JSON を要求する。静的アセットの
    // MIME 推測や _headers の上書きに依存せず、Worker が型を固定して返す。
    return Response.json(appleAppSiteAssociation, {
      headers: { "cache-control": "public, max-age=3600" },
    });
  }

  if (isSharePath(pathname)) {
    return forwardToApi(request, url, env, { crawler: false });
  }

  if (
    pathname === "/" &&
    request.method === "GET" &&
    !hasClerkSession(request)
  ) {
    return withVary(
      Response.redirect(new URL("/welcome", request.url), 302),
      "Cookie",
    );
  }

  if (isUserProfilePath(pathname)) {
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      isCrawler(request)
    ) {
      url.pathname = pathname.replace(/\/$/, "");
      const res = await forwardToApi(request, url, env, { crawler: true });
      return withVary(res, "User-Agent");
    }
    const res = await env.ASSETS.fetch(request);
    return withVary(res, "User-Agent");
  }

  const handle = handleFromProfilePath(pathname);
  if (handle) {
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      isCrawler(request)
    ) {
      url.pathname = `/user/by-handle/${encodeURIComponent(handle)}`;
      const res = await forwardToApi(request, url, env, { crawler: true });
      return withVary(res, "User-Agent");
    }
    const res = await env.ASSETS.fetch(request);
    return withVary(res, "User-Agent");
  }

  if (["/welcome", "/privacy", "/terms", "/support"].includes(pathname)) {
    return env.ASSETS.fetch(request);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return env.ASSETS.fetch(request);
  }
  const assetRequest =
    request.method === "GET"
      ? request
      : new Request(request.url, { headers: request.headers });
  const res = await env.ASSETS.fetch(assetRequest);
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) {
    return res;
  }
  const rawHtml = await res.text();
  if (isPrerenderedSeasonHtml(pathname, rawHtml)) {
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(request.method === "HEAD" ? null : rawHtml, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }
  const html = addNoindex(rawHtml);
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.delete("content-encoding");
  let response = new Response(request.method === "HEAD" ? null : html, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
  if (pathname === "/") {
    response = withVary(response, "Cookie");
  }
  return response;
}

export default {
  async fetch(request, env) {
    // public/_headers は Worker が返した応答には付かないため、ここで全応答に付ける。
    return withSecurityHeaders(await route(request, env), env);
  },
} satisfies ExportedHandler<Env>;
