import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RESERVED_HANDLES } from "@animeishi/shared";
import { redirectSystemPath } from "@mobile/app/+native-intent";
import { appleAppSiteAssociation } from "@mobile/worker/appleAppSiteAssociation";

const appDir = join(__dirname, "../../app");

function collectRoutes(dir = appDir, prefix = "/"): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith("_") || entry.name.startsWith("+")) continue;
    if (entry.isDirectory()) {
      const segment = /^\(.+\)$/.test(entry.name) ? "" : `${entry.name}/`;
      routes.push(
        ...collectRoutes(join(dir, entry.name), `${prefix}${segment}`),
      );
      continue;
    }
    const match = entry.name.match(
      /^(.*?)(?:\.(web|native|ios|android))?\.(?:ts|tsx|js|jsx)$/,
    );
    if (!match) continue;
    const [, name, platform] = match;
    if (platform === "web" || platform === "android") continue;
    if (name === "_layout") continue;
    routes.push(
      name === "index" ? prefix.replace(/\/$/, "") || "/" : `${prefix}${name}`,
    );
  }
  return [...new Set(routes)];
}

function routeMatches(path: string, route: string): boolean {
  const pathSegments = path.split("/").filter(Boolean);
  const routeSegments = route.split("/").filter(Boolean);
  if (pathSegments.length !== routeSegments.length) return false;
  return routeSegments.every(
    (segment, index) =>
      /^\[.+\]$/.test(segment) || segment === pathSegments[index],
  );
}

describe("redirectSystemPath", () => {
  it("expo-sharing のディープリンクを共有受け取り画面に振り替える", () => {
    expect(redirectSystemPath({ path: "animeishi://expo-sharing" })).toBe(
      "/incoming-share",
    );
  });

  it("QR の名刺 URL など他のディープリンクは素通しする", () => {
    const path = "animeishi://user/user_2abcDEF1234567890ghijKLMN";
    expect(redirectSystemPath({ path })).toBe(path);
  });

  it("本番 Web の Universal Link はオリジンを落として内部ルートへ変換する", () => {
    expect(
      redirectSystemPath({
        path: "https://animeishi.uomi.dev/work/123?x=1#frag",
      }),
    ).toBe("/work/123?x=1#frag");
    expect(
      redirectSystemPath({
        path: "https://animeishi.uomi.dev/user/user_abc?qt=token",
      }),
    ).toBe("/user/user_abc?qt=token");
    expect(
      redirectSystemPath({ path: "https://animeishi.uomi.dev/uomi_123" }),
    ).toBe("/uomi_123");
  });

  it("AASA の対象パスは既存の expo-router ルートへ解決される", () => {
    const routes = collectRoutes();
    const patterns = appleAppSiteAssociation.applinks.details.flatMap(
      (detail) => detail.components.map((component) => component["/"]),
    );

    const components = appleAppSiteAssociation.applinks.details.flatMap(
      (detail) => detail.components,
    );
    expect(
      components.filter(
        (component) =>
          "exclude" in component &&
          component.exclude === true &&
          ["/welcome", "/privacy", "/terms", "/support"].includes(
            component["/"],
          ),
      ),
    ).toHaveLength(4);

    const excludedPatterns = new Set(
      components
        .filter(
          (component) => "exclude" in component && component.exclude === true,
        )
        .map((component) => component["/"]),
    );
    for (const pattern of patterns) {
      if (excludedPatterns.has(pattern)) continue;
      const samplePath = pattern.replaceAll("*", "value");
      const internalPath = redirectSystemPath({
        path: `https://animeishi.uomi.dev${samplePath}`,
      });
      expect(
        routes.some((route) => routeMatches(internalPath, route)),
        `${pattern} -> ${internalPath}`,
      ).toBe(true);
    }
  });

  it("トップレベルの静的ルートはハンドル予約語に含まれる", () => {
    const reserved = new Set<string>(RESERVED_HANDLES);
    const staticTopLevelRoutes = collectRoutes()
      .map((route) => route.replace(/^\//, ""))
      .filter(
        (route) =>
          route.length > 0 && !route.includes("/") && !/^\[.+\]$/.test(route),
      );

    for (const route of staticTopLevelRoutes) {
      expect(
        reserved.has(route),
        `${route} を RESERVED_HANDLES に追加する`,
      ).toBe(true);
    }
  });

  it("別ドメインの URL はそのまま返す", () => {
    const path = "https://example.com/user/user_abc";
    expect(redirectSystemPath({ path })).toBe(path);
  });

  it("パース不能なパスもそのまま返して既定の処理に委ねる", () => {
    expect(redirectSystemPath({ path: "not a url" })).toBe("not a url");
  });
});
