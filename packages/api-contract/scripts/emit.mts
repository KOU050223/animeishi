import { routes } from "@animeishi/api/src/app.ts";
import { openApiDocumentConfig } from "@animeishi/api/src/lib/openapi.ts";

// generate / check で共用する生成処理。API 本体のモジュール（src/index）
// ではなく src/app から routes を取るのは、index が cloudflare:* モジュールを
// import する Worker エントリ（Sentry・Workflows）を含み、Node 上で評価できないため。

export function buildOpenApiJson(): string {
  const document = routes.getOpenAPI31Document({
    ...openApiDocumentConfig,
    openapi: "3.1.0",
  });
  return `${JSON.stringify(document, null, 2)}\n`;
}
