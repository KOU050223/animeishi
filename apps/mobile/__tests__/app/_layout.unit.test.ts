import { describe, expect, test } from "vitest";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(__dirname, "../..");

describe("root router layout", () => {
  test("declares the concrete public user profile route", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="user/[uid]" />');
    expect(source).not.toContain('<Stack.Screen name="user" />');
  });

  test("declares the public handle profile route", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="[handle]" />');
    expect(source).toContain('segments[0] === "[handle]"');
  });

  test("does not redirect to handle setup during onboarding", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('segments[0] !== "onboarding"');
    expect(source).toContain('postAuthFlow === "idle"');
  });

  test("declares the public legal document routes", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="privacy" />');
    expect(source).toContain('<Stack.Screen name="terms" />');
    expect(source).toContain('segments[0] === "privacy"');
    expect(source).toContain('segments[0] === "terms"');
  });

  test("does not add a second route for the home URL", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).not.toContain('segments[0] === "index"');
    expect(fs.existsSync(path.join(rootDir, "app/index.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, "app/index.web.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(rootDir, "app/welcome.web.tsx"))).toBe(true);
  });

  test("declares the public support route", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="support" />');
    expect(source).toContain('segments[0] === "support"');
  });

  test("declares the incoming share route", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="incoming-share"');
    expect(source).toContain('segments[0] === "incoming-share"');
  });

  test("shows shared links without sign-in", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('segments[0] === "share"');
  });

  test("declares the changelog route", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('<Stack.Screen name="changelog" />');
  });

  test("sets a default header title so route names never leak into the header", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain('title: t("読み込み中...")');
  });

  test("follows the OS appearance with a navigation ThemeProvider", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain("ThemeProvider");
    expect(source).toContain("DarkTheme");
    expect(source).toContain("useColorScheme");
    expect(source).toContain(
      'colorScheme === "dark" ? DarkTheme : DefaultTheme',
    );
  });

  test("exports a route ErrorBoundary so crashes get a retry UI", () => {
    const source = fs.readFileSync(
      path.join(rootDir, "app/_layout.tsx"),
      "utf8",
    );

    expect(source).toContain("export function ErrorBoundary");
  });
});
