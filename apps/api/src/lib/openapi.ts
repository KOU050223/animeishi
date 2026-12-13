import { swaggerUI } from "@hono/swagger-ui";
import { z, OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import type { Context, Env } from "hono";
import { handleError, reportApiFailure } from "@api/observability";

/**
 * API エラー応答の共通形。ルート・ミドルウェアとも `{error, code}` を返す。
 * `code` はクライアントが表示文言を引くための機械可読な識別子（snake_case）、
 * `error` は開発者向けの英語メッセージ（issue #838）。
 */
export const errorResponseSchema = z.object({
  error: z.string(),
  code: z.string(),
});

/**
 * レート制限（429）応答の OpenAPI 定義を作る。
 * API の 429 はすべて Retry-After（秒）を返す契約。
 */
export function rateLimitedErrorResponse(description: string) {
  return {
    content: { "application/json": { schema: errorResponseSchema } },
    headers: z.object({ "Retry-After": z.string() }),
    description,
  };
}

/** Annict 上流のレート制限（429 + Retry-After）。code は annict_rate_limited。 */
export const annictRateLimitedResponse = rateLimitedErrorResponse(
  "Annict のレート制限（Retry-After ヘッダ付き）",
);

/** Annict 上流の障害（502）。code は annict_upstream。 */
export const annictUpstreamErrorResponse = {
  content: { "application/json": { schema: errorResponseSchema } },
  description: "Annict の障害",
};

/** 共用トークンの拒否（503）。code は annict_shared_token_unavailable。 */
export const annictSharedTokenUnavailableResponse = {
  content: { "application/json": { schema: errorResponseSchema } },
  description: "Annict の共用トークンが使えない（本人の Annict 連携が必要）",
};

export const reportCreateSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Report reason is required")
    .max(500, "Report reason must be 500 characters or less"),
});

export const successResponseSchema = z.object({ success: z.boolean() });

export const bearerAuth = [{ bearerAuth: [] }];

/**
 * Annict のトークンを使うルートの security 要件。ネイティブは
 * X-Annict-Token ヘッダで運び、Web はサーバーが D1 に保存したトークンを
 * 使うため、ヘッダ無し（Bearer のみ）も許す。
 */
export const bearerAuthWithAnnict: Record<string, string[]>[] = [
  { bearerAuth: [], annictToken: [] },
  { bearerAuth: [] },
];

const HTTP_EXCEPTION_CODES: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  409: "conflict",
  413: "payload_too_large",
  415: "unsupported_media_type",
  422: "unprocessable_content",
};

function httpExceptionCode(status: number): string {
  return (
    HTTP_EXCEPTION_CODES[status] ??
    (status >= 500 ? "internal_error" : "bad_request")
  );
}

const binaryImageMediaTypes = ["image/webp", "image/jpeg", "image/png"];
const openApi30BinarySchema = { type: "string", format: "binary" };
const httpMethods = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
];

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function addOpenApi30BinarySchemasToContent(content: unknown): void {
  const contentObject = asObject(content);
  if (!contentObject) return;
  for (const mediaType of binaryImageMediaTypes) {
    const mediaTypeObject = asObject(contentObject[mediaType]);
    if (mediaTypeObject && mediaTypeObject.schema === undefined) {
      mediaTypeObject.schema = openApi30BinarySchema;
    }
  }
}

// createRoute の画像バイナリは OpenAPI 3.1 向けに schema を置かない。
// 3.0 では生バイトを type: string / format: binary で表す必要があるため、
// /doc の応答だけ 3.0 形式に補う。ルート定義に format: binary を残すと、
// 3.1 生成物でも string 型として読み取られるため両立できない。
function addOpenApi30BinarySchemas(document: unknown): void {
  const paths = asObject(asObject(document)?.paths);
  if (!paths) return;
  for (const pathItemValue of Object.values(paths)) {
    const pathItem = asObject(pathItemValue);
    if (!pathItem) continue;
    for (const method of httpMethods) {
      const operation = asObject(pathItem[method]);
      if (!operation) continue;
      addOpenApi30BinarySchemasToContent(
        asObject(operation.requestBody)?.content,
      );
      const responses = asObject(operation.responses);
      for (const responseValue of Object.values(responses ?? {})) {
        addOpenApi30BinarySchemasToContent(asObject(responseValue)?.content);
      }
    }
  }
}

type ValidationIssue = {
  message: string;
  params?: { code?: unknown } | undefined;
};

function openapiValidationHook(
  result: { success: boolean; error?: { issues: ValidationIssue[] } },
  c: Context,
) {
  if (!result.success) {
    const issue = result.error?.issues[0];
    const paramsCode = issue?.params?.code;
    return c.json(
      {
        error: issue?.message ?? "Invalid request",
        code: typeof paramsCode === "string" ? paramsCode : "invalid_request",
      },
      400,
    );
  }
}

export function createOpenApiApp<E extends Env>() {
  const app = new OpenAPIHono<E>({ defaultHook: openapiValidationHook });
  app.onError((e, c) => {
    if (e instanceof HTTPException) {
      if (e.status >= 500) reportApiFailure(e, c, e.status);
      return c.json(
        { error: e.message, code: httpExceptionCode(e.status) },
        e.status,
      );
    }
    return handleError(e, c);
  });
  return app;
}

export const openApiDocumentConfig = {
  openapi: "3.0.0",
  info: {
    title: "Animeishi API",
    version: "0.0.1",
    description:
      "Animeishi アプリ向け API。Bearer 認証が必要なエンドポイントには" +
      " Clerk の JWT を `Authorization: Bearer <token>` として付ける。",
  },
};

const OPENAPI_DOC_PATH = "/doc";
export const OPENAPI_UI_PATH = "/ui";

export function registerOpenApiDocs<E extends Env>(app: OpenAPIHono<E>): void {
  app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
    type: "http",
    scheme: "bearer",
    description: "Clerk の JWT（Authorization: Bearer <token>）",
  });
  app.openAPIRegistry.registerComponent("securitySchemes", "annictToken", {
    type: "apiKey",
    in: "header",
    name: "X-Annict-Token",
    description:
      "Annict のアクセストークン（ネイティブのみ。Web は連携時に保存したトークンをサーバーが使う）",
  });
  app.get(OPENAPI_DOC_PATH, (c) => {
    const document = app.getOpenAPIDocument(openApiDocumentConfig);
    addOpenApi30BinarySchemas(document);
    return c.json(document);
  });
  const ui = swaggerUI<E>({ url: OPENAPI_DOC_PATH });
  app.get(OPENAPI_UI_PATH, async (c) => {
    const res = await ui(c, async () => {});
    return res ?? c.notFound();
  });
}
