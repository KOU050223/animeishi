import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";

const appDir = path.resolve(__dirname, "../../app");

const REDIRECTS: Record<string, string> = {
  "anime-list.tsx": "/(tabs)/library?section=anime",
  "watch-history.tsx": "/(tabs)/library?section=history",
  "favorites.tsx": "/(tabs)/library?section=favorites",
  "qr.tsx": "/qr-exchange",
  "profile.tsx": "/(tabs)/card",
};

describe("旧タブパスのリダイレクト", () => {
  test.each(Object.entries(REDIRECTS))(
    "%s は %s へ Redirect する",
    (file, href) => {
      const source = fs.readFileSync(path.join(appDir, file), "utf8");

      expect(source).toContain(`<Redirect href="${href}"`);
    },
  );

  test("friends.tsx はフレンド一覧画面を出す", () => {
    const source = fs.readFileSync(path.join(appDir, "friends.tsx"), "utf8");

    expect(source).toContain("<FriendsSection />");
  });

  test("social.tsx は旧 section ごと新しい場所へ Redirect する", () => {
    const source = fs.readFileSync(path.join(appDir, "social.tsx"), "utf8");

    expect(source).toContain('"/qr-exchange"');
    expect(source).toContain('"/friends?requests=open"');
    expect(source).toContain(
      'if (section === "activity") return <Redirect href="/"',
    );
    expect(source).toContain('"/(tabs)/card"');
  });
});
