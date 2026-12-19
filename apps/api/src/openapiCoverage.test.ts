import { describe, expect, it } from "vitest";
import { routes } from "@api/index";

const NON_JSON_ROUTES = [
  /^GET \/share\//,
  /^GET \/fonts\//,
  /^GET \/images\//,
  /^GET \/me\/profile\/avatar\/\*$/,
  /^GET \/me\/meishi-assets\/\*$/,
  /^GET \/doc$/,
  /^GET \/ui$/,
];

const ALLOWLIST = [...NON_JSON_ROUTES];

function toOpenApiPath(path: string): string {
  return path.replace(/:(\w+)(\{[^}]*\})?/g, "{$1}");
}

async function documentedOperations(): Promise<Set<string>> {
  const res = await routes.request("/doc", {}, {});
  const doc = await res.json<{
    paths: Record<string, Record<string, unknown>>;
  }>();
  return new Set(
    Object.entries(doc.paths).flatMap(([path, operations]) =>
      Object.keys(operations).map(
        (method) => `${method.toUpperCase()} ${path}`,
      ),
    ),
  );
}

function registeredOperations(): string[] {
  // ミドルウェア（app.use）は method が ALL で登録される。
  const operations = routes.routes
    .filter((route) => route.method !== "ALL")
    .map((route) => `${route.method} ${toOpenApiPath(route.path)}`);
  return [...new Set(operations)];
}

describe("OpenAPI ドキュメントの網羅", () => {
  it("許可リスト以外の全ルートが /doc に載っている", async () => {
    const documented = await documentedOperations();

    const undocumented = registeredOperations().filter(
      (operation) =>
        !documented.has(operation) &&
        !ALLOWLIST.some((pattern) => pattern.test(operation)),
    );

    expect(undocumented).toEqual([]);
  });

  it("許可リストの各項目が実在するルートに一致する", () => {
    const operations = registeredOperations();

    const stale = ALLOWLIST.filter(
      (pattern) => !operations.some((operation) => pattern.test(operation)),
    );

    expect(stale).toEqual([]);
  });
});

describe("Hono RPC クライアントから呼べるパス", () => {
  // hc は URL 末尾の /index を取り除く（removeIndexString）ので、`.index.$get` は
  // 親のパスを叩いてしまう（issue #1046）。
  it("パスの末尾が index のルートを登録しない", () => {
    const indexRoutes = registeredOperations().filter((operation) =>
      operation.endsWith("/index"),
    );

    expect(indexRoutes).toEqual([]);
  });
});
