import { describe, it, expect, beforeEach } from "vitest";
import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { applyApiErrorHandling } from "../../test-utils/apiApp";
import { fonts } from "./index";

const TEST_BINDINGS = {
  AVATARS: env.AVATARS,
};

const FAKE_TTF_BYTES = new Uint8Array([0x00, 0x01, 0x00, 0x00, 0x00, 0x0c]);
const FAKE_OFL_TEXT = "SIL OPEN FONT LICENSE Version 1.1";

function buildApp() {
  const app = applyApiErrorHandling(
    new Hono<{ Bindings: { AVATARS: R2Bucket } }>(),
  );
  app.route("/fonts", fonts);
  return app;
}

describe("GET /fonts/:filename（名刺フォント配信）", () => {
  beforeEach(async () => {
    await caches.default.delete("http://localhost/fonts/noto-sans-jp-400.ttf");
    await caches.default.delete("http://localhost/fonts/noto-sans-jp-OFL.txt");
    await caches.default.delete("http://localhost/fonts/klee-one-600.ttf");
    const listed = await env.AVATARS.list({ prefix: "fonts/" });
    if (listed.objects.length > 0) {
      await env.AVATARS.delete(listed.objects.map((o) => o.key));
    }
  });

  it("許可リストの TTF を R2 から immutable キャッシュ付きで配信する", async () => {
    await env.AVATARS.put("fonts/noto-sans-jp-400.ttf", FAKE_TTF_BYTES, {
      httpMetadata: { contentType: "font/ttf" },
    });

    const res = await buildApp().request(
      "/fonts/noto-sans-jp-400.ttf",
      { method: "GET" },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("font/ttf");
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(res.headers.get("etag")).toBeTruthy();
    expect(res.headers.get("content-length")).toBe(
      String(FAKE_TTF_BYTES.byteLength),
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(FAKE_TTF_BYTES);
  });

  it("許可リストの SIL OFL ライセンス文も配信する", async () => {
    await env.AVATARS.put("fonts/noto-sans-jp-OFL.txt", FAKE_OFL_TEXT, {
      httpMetadata: { contentType: "text/plain; charset=utf-8" },
    });

    const res = await buildApp().request(
      "/fonts/noto-sans-jp-OFL.txt",
      { method: "GET" },
      TEST_BINDINGS,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe(FAKE_OFL_TEXT);
  });

  it("2 回目はエッジキャッシュから返し、R2 を読まない", async () => {
    await env.AVATARS.put("fonts/klee-one-600.ttf", FAKE_TTF_BYTES, {
      httpMetadata: { contentType: "font/ttf" },
    });

    const first = await buildApp().request(
      "/fonts/klee-one-600.ttf",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(first.status).toBe(200);
    await first.arrayBuffer();

    await env.AVATARS.delete("fonts/klee-one-600.ttf");

    const second = await buildApp().request(
      "/fonts/klee-one-600.ttf",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(second.status).toBe(200);
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(FAKE_TTF_BYTES);
  });

  it("R2 に未配置のフォントは no-store の 404 を返しキャッシュしない", async () => {
    const first = await buildApp().request(
      "/fonts/noto-sans-jp-400.ttf",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(first.status).toBe(404);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(await first.json()).toEqual({
      error: "Not found",
      code: "not_found",
    });

    await env.AVATARS.put("fonts/noto-sans-jp-400.ttf", FAKE_TTF_BYTES, {
      httpMetadata: { contentType: "font/ttf" },
    });
    const second = await buildApp().request(
      "/fonts/noto-sans-jp-400.ttf",
      { method: "GET" },
      TEST_BINDINGS,
    );
    expect(second.status).toBe(200);
  });

  it("許可リスト外のファイル名や存在しないウェイトは 404 を返す", async () => {
    for (const path of [
      "/fonts/unknown.ttf",
      "/fonts/klee-one-700.ttf",
      "/fonts/rocknroll-one-700.ttf",
      "/fonts/..%2Favatars%2Fsecret.png",
    ]) {
      const res = await buildApp().request(
        path,
        { method: "GET" },
        TEST_BINDINGS,
      );
      expect(res.status).toBe(404);
    }
  });
});
