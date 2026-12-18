/**
 * @jest-environment <rootDir>/jest.jsdom-env.cjs
 */
import { meishiFontLoader } from "./loader.web";

describe("meishiFontLoader (web)", () => {
  const originalFetch = global.fetch;
  let fontsLoadMock: jest.Mock;

  beforeEach(() => {
    document.head.innerHTML = "";
    meishiFontLoader.resetForTest();
    fontsLoadMock = jest.fn(async () => []);
    Object.defineProperty(document, "fonts", {
      value: {
        load: fontsLoadMock,
      },
      configurable: true,
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("system は undefined と元ウェイトを返し、カスタム書体は Google Fonts 名と解決済みウェイトを返す", () => {
    expect(meishiFontLoader.resolveStyle("system", "black")).toEqual({
      fontFamily: undefined,
      fontWeight: "900",
    });
    expect(meishiFontLoader.resolveStyle("kleeOne", "bold")).toEqual({
      fontFamily: '"Klee One", sans-serif',
      fontWeight: "600",
    });
    expect(meishiFontLoader.resolveStyle("dotGothic16", "bold")).toEqual({
      fontFamily: '"DotGothic16", monospace',
      fontWeight: "400",
    });
  });

  it("Google Fonts の link 要素を crossorigin=anonymous で挿入し document.fonts.load で待機する", async () => {
    const loadPromise = meishiFontLoader.load({
      family: "notoSansJp",
      weight: 700,
      text: "名刺",
    });

    const link = document.head.querySelector<HTMLLinkElement>(
      'link[data-meishi-font="notoSansJp"]',
    );
    expect(link).not.toBeNull();
    expect(link?.rel).toBe("stylesheet");
    expect(link?.crossOrigin).toBe("anonymous");
    expect(link?.href).toBe(
      "https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap",
    );

    link?.dispatchEvent(new Event("load"));
    const ok = await loadPromise;
    expect(ok).toBe(true);
    expect(meishiFontLoader.isLoaded("notoSansJp", 700)).toBe(true);
    expect(fontsLoadMock).toHaveBeenCalledWith(
      '700 16px "Noto Sans JP"',
      "刺名",
    );
  });

  it("prefetchPickerFonts は 14 書体分の link 要素を挿入する", () => {
    meishiFontLoader.prefetchPickerFonts();
    const links = document.head.querySelectorAll("link[data-meishi-font]");
    expect(links).toHaveLength(14);
  });

  it("prepareDocumentFontsForExport はサブセット CSS を取得して woff2 を data URL 化する", async () => {
    const fakeWoff2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32]);
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (url.startsWith("https://fonts.googleapis.com/css2")) {
        return {
          ok: true,
          headers: { get: () => "text/css" },
          text: async () =>
            `@font-face { font-family: 'Noto Sans JP'; font-weight: 700; src: url(https://fonts.gstatic.com/s/test.woff2) format('woff2'); }`,
        } as unknown as Response;
      }
      return {
        ok: true,
        headers: { get: () => "font/woff2" },
        arrayBuffer: async () => fakeWoff2.buffer,
      } as unknown as Response;
    }) as typeof fetch;

    const promise = meishiFontLoader.prepareDocumentFontsForExport([
      { family: "notoSansJp", weight: 700, text: "名刺" },
    ]);
    const link = document.head.querySelector<HTMLLinkElement>(
      'link[data-meishi-font="notoSansJp"]',
    );
    link?.dispatchEvent(new Event("load"));

    const css = await promise;
    expect(css).toContain("font-family: 'Noto Sans JP'");
    expect(css).toContain("url(data:font/woff2;base64,d09GMg==)");
  });
});
