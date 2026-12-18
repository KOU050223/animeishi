import { apiUrl } from "@mobile/lib/apiUrl";
import { meishiFontLoader } from "./loader.native";

const mockFontIsLoaded = jest.fn<boolean, [string]>();
const mockFontLoadAsync = jest.fn<
  Promise<void>,
  [Record<string, { uri: string }>]
>();
const mockVirtualFiles = new Map<string, number>();
const mockVirtualDirs = new Set<string>(["file:///cache"]);
const mockDownloadFileAsync = jest.fn();

jest.mock("expo-font", () => ({
  isLoaded: (name: string) => mockFontIsLoaded(name),
  loadAsync: (map: Record<string, { uri: string }>) => mockFontLoadAsync(map),
}));

jest.mock("expo-file-system", () => {
  const joinUri = (...uris: (string | { uri: string })[]) =>
    uris
      .map((u) => (typeof u === "string" ? u : u.uri))
      .join("/")
      .replace(/\/+/g, "/")
      .replace(/^file:\//, "file:///");

  class Directory {
    uri: string;
    constructor(...uris: (string | { uri: string })[]) {
      this.uri = joinUri(...uris);
    }
    get exists() {
      return mockVirtualDirs.has(this.uri);
    }
    create() {
      mockVirtualDirs.add(this.uri);
    }
  }

  class File {
    uri: string;
    constructor(...uris: (string | { uri: string })[]) {
      this.uri = joinUri(...uris);
    }
    get exists() {
      return mockVirtualFiles.has(this.uri);
    }
    get size() {
      return mockVirtualFiles.get(this.uri) ?? 0;
    }
    delete() {
      mockVirtualFiles.delete(this.uri);
    }
    async move(dest: File) {
      const size = mockVirtualFiles.get(this.uri);
      mockVirtualFiles.delete(this.uri);
      if (size !== undefined) {
        mockVirtualFiles.set(dest.uri, size);
      }
      this.uri = dest.uri;
    }
    static downloadFileAsync(
      url: string,
      destination: File,
      options?: { idempotent?: boolean },
    ) {
      return mockDownloadFileAsync(url, destination, options);
    }
  }

  return {
    Directory,
    File,
    Paths: {
      get cache() {
        return new Directory("file:///cache");
      },
    },
  };
});

describe("meishiFontLoader (native)", () => {
  beforeEach(() => {
    mockVirtualFiles.clear();
    mockVirtualDirs.clear();
    mockVirtualDirs.add("file:///cache");
    mockFontIsLoaded.mockReset().mockReturnValue(false);
    mockFontLoadAsync.mockReset().mockResolvedValue(undefined);
    mockDownloadFileAsync.mockReset().mockImplementation(async (_url, dest) => {
      mockVirtualFiles.set(dest.uri, 1024);
      return dest;
    });
    meishiFontLoader.resetForTest();
  });

  it("未読み込みのカスタム書体はシステムフォントへフォールバックし、読み込み後に実書体名を返す", async () => {
    expect(meishiFontLoader.resolveStyle("kleeOne", "bold")).toEqual({
      fontFamily: undefined,
      fontWeight: "700",
    });

    const ok = await meishiFontLoader.load({ family: "kleeOne", weight: 600 });
    expect(ok).toBe(true);
    expect(mockDownloadFileAsync).toHaveBeenCalledWith(
      `${apiUrl.replace(/\/+$/, "")}/fonts/klee-one-600.ttf`,
      expect.objectContaining({
        uri: expect.stringContaining(
          "file:///cache/meishi-fonts/klee-one-600.ttf",
        ),
      }),
      { idempotent: true },
    );
    expect(mockFontLoadAsync).toHaveBeenCalledWith({
      "meishi-klee-one-600": {
        uri: "file:///cache/meishi-fonts/klee-one-600.ttf",
      },
    });
    expect(meishiFontLoader.resolveStyle("kleeOne", "bold")).toEqual({
      fontFamily: "meishi-klee-one-600",
      fontWeight: undefined,
    });
  });

  it("キャッシュ済みのファイルがあれば通信せず Font.loadAsync で登録する", async () => {
    mockVirtualDirs.add("file:///cache/meishi-fonts");
    mockVirtualFiles.set(
      "file:///cache/meishi-fonts/dot-gothic-16-400.ttf",
      2048,
    );

    const ok = await meishiFontLoader.load({
      family: "dotGothic16",
      weight: 400,
    });
    expect(ok).toBe(true);
    expect(mockDownloadFileAsync).not.toHaveBeenCalled();
    expect(mockFontLoadAsync).toHaveBeenCalledWith({
      "meishi-dot-gothic-16-400": {
        uri: "file:///cache/meishi-fonts/dot-gothic-16-400.ttf",
      },
    });
  });

  it("同時呼び出しを重複排除し、ダウンロードは 1 回だけ行う", async () => {
    const [a, b] = await Promise.all([
      meishiFontLoader.load({ family: "notoSansJp", weight: 400 }),
      meishiFontLoader.load({ family: "notoSansJp", weight: 400 }),
    ]);
    expect(a).toBe(true);
    expect(b).toBe(true);
    expect(mockDownloadFileAsync).toHaveBeenCalledTimes(1);
    expect(mockFontLoadAsync).toHaveBeenCalledTimes(1);
  });

  it("ダウンロード失敗時は false を返し、一時ファイルを残さない", async () => {
    mockDownloadFileAsync.mockImplementation(async (_url, dest) => {
      mockVirtualFiles.set(dest.uri, 128);
      throw new Error("network error");
    });

    const ok = await meishiFontLoader.load({
      family: "shipporiMincho",
      weight: 700,
    });
    expect(ok).toBe(false);
    expect(mockVirtualFiles.size).toBe(0);
    expect(meishiFontLoader.resolveStyle("shipporiMincho", "bold")).toEqual({
      fontFamily: undefined,
      fontWeight: "700",
    });
  });

  it("prefetchPickerFonts はキャッシュ済みの書体だけを読み込み、未キャッシュ書体は通信しない", async () => {
    mockVirtualDirs.add("file:///cache/meishi-fonts");
    mockVirtualFiles.set(
      "file:///cache/meishi-fonts/noto-serif-jp-400.ttf",
      4096,
    );

    meishiFontLoader.prefetchPickerFonts();
    await new Promise((r) => setTimeout(r, 0));

    expect(mockDownloadFileAsync).not.toHaveBeenCalled();
    expect(mockFontLoadAsync).toHaveBeenCalledTimes(1);
    expect(mockFontLoadAsync).toHaveBeenCalledWith({
      "meishi-noto-serif-jp-400": {
        uri: "file:///cache/meishi-fonts/noto-serif-jp-400.ttf",
      },
    });
  });
});
