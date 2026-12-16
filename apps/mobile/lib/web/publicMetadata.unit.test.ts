import { describe, expect, it } from "vitest";
import { publicMetadata } from "./publicMetadata";

describe("公開ページのメタデータ", () => {
  const meta = publicMetadata("/privacy", "タイトル", "説明文");

  it("canonical を本番オリジンの絶対 URL で返す", () => {
    expect(meta.alternates?.canonical).toBe(
      "https://animeishi.uomi.dev/privacy",
    );
  });

  it("ブラウザタブ用の title は出さず +html.tsx の共通タイトルに任せる", () => {
    expect(meta.title).toBeUndefined();
  });

  it("description は検索向けに残し、OGP と Twitter カードに同じ title/description を持つ", () => {
    expect(meta.description).toBe("説明文");
    expect(meta.openGraph?.title).toBe("タイトル");
    expect(meta.openGraph?.description).toBe("説明文");
    expect(meta.twitter?.title).toBe("タイトル");
    expect(meta.twitter?.description).toBe("説明文");
  });
});
