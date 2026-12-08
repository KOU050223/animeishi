import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";

const tabsDir = path.resolve(__dirname, "../../../app/(tabs)");

function layoutSource(file: "_layout.tsx" | "_layout.web.tsx"): string {
  return fs.readFileSync(path.join(tabsDir, file), "utf8");
}

describe("(tabs) layout", () => {
  test("ネイティブは NativeTabs、Web は JS Tabs のレイアウトを使う", () => {
    expect(layoutSource("_layout.tsx")).toContain(
      'from "expo-router/native-tabs"',
    );
    expect(layoutSource("_layout.web.tsx")).toContain("<Tabs.Screen");
  });

  test("profile tab exposes a stable testID for Maestro E2E", () => {
    expect(layoutSource("_layout.tsx")).toContain(
      'testID="profile-tab-button"',
    );
    expect(layoutSource("_layout.web.tsx")).toContain(
      'tabBarButtonTestID: "profile-tab-button"',
    );
  });

  test.each(["_layout.tsx", "_layout.web.tsx"] as const)(
    "%s のタブは ホーム / ライブラリ / ひろば / QR・フレンド / プロフ の 5 つだけ",
    (file) => {
      const names = [
        ...layoutSource(file).matchAll(
          /<(?:NativeTabs\.Trigger|Tabs\.Screen)\s+name="([^"]+)"/g,
        ),
      ].map((m) => m[1]);

      expect(names).toEqual([
        "(home)",
        "library",
        "hiroba",
        "social",
        "profile",
      ]);
    },
  );

  test.each([
    "ライブラリタブ",
    "ひろばタブ",
    "QR・フレンドタブ",
    "プロフィールタブ",
  ] as const)("%s のアクセシビリティラベルが両レイアウトにある", (label) => {
    expect(layoutSource("_layout.tsx")).toContain(
      `accessibilityLabel={t("${label}")}`,
    );
    expect(layoutSource("_layout.web.tsx")).toContain(
      `tabBarAccessibilityLabel: t("${label}")`,
    );
  });

  test("ネイティブの QR・フレンドタブのバッジは常に描画し 0 件で children を渡さない", () => {
    const source = layoutSource("_layout.tsx");
    expect(source).toContain("<NativeTabs.Trigger.Badge");
    expect(source).toContain("hidden={friendRequestCount === 0}");
    expect(source).toContain("tabBadgeText(friendRequestCount)");
    expect(source).not.toContain("{String(friendRequestCount)}");
  });
});
