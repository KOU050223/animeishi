import { describe, expect, it } from "vitest";
import {
  resolveActiveSidebarNav,
  shouldShowSidebarForSegments,
} from "./sidebarRoutes";

describe("sidebarRoutes", () => {
  it("サインイン後の主要画面・子画面でサイドバーを表示する", () => {
    expect(shouldShowSidebarForSegments(["(tabs)", "(home)"])).toBe(true);
    expect(shouldShowSidebarForSegments(["(tabs)", "library"])).toBe(true);
    expect(shouldShowSidebarForSegments(["(tabs)", "hiroba"])).toBe(true);
    expect(shouldShowSidebarForSegments(["(tabs)", "card"])).toBe(true);
    expect(shouldShowSidebarForSegments(["settings"])).toBe(true);
    expect(shouldShowSidebarForSegments(["achievements"])).toBe(true);
    expect(shouldShowSidebarForSegments(["changelog"])).toBe(true);
    expect(shouldShowSidebarForSegments(["meishi", "index"])).toBe(true);
  });

  it("認証・オンボーディング・共有ページ・エディタではサイドバーを隠す", () => {
    expect(shouldShowSidebarForSegments([])).toBe(false);
    expect(shouldShowSidebarForSegments(["(auth)", "sign-in"])).toBe(false);
    expect(shouldShowSidebarForSegments(["welcome"])).toBe(false);
    expect(shouldShowSidebarForSegments(["onboarding"])).toBe(false);
    expect(shouldShowSidebarForSegments(["share", "work-lists", "tok"])).toBe(
      false,
    );
    expect(shouldShowSidebarForSegments(["meishi", "edit"])).toBe(false);
    expect(shouldShowSidebarForSegments(["tier-list"])).toBe(false);
  });

  it("各ルートに対応するアクティブ項目を返す", () => {
    expect(resolveActiveSidebarNav(["(tabs)", "(home)"])).toBe("home");
    expect(resolveActiveSidebarNav(["(tabs)", "library"])).toBe("library");
    expect(resolveActiveSidebarNav(["(tabs)", "hiroba"])).toBe("hiroba");
    expect(resolveActiveSidebarNav(["(tabs)", "card"])).toBe("card");
    expect(resolveActiveSidebarNav(["achievements"])).toBe("card");
    expect(resolveActiveSidebarNav(["(tabs)", "meishicho"])).toBe("meishicho");
    expect(resolveActiveSidebarNav(["friends"])).toBe("meishicho");
    expect(resolveActiveSidebarNav(["qr-exchange"])).toBe("meishicho");
    expect(resolveActiveSidebarNav(["user"])).toBe("meishicho");
    expect(resolveActiveSidebarNav(["settings"])).toBe("settings");
    expect(resolveActiveSidebarNav(["profile-edit"])).toBe("settings");
    expect(resolveActiveSidebarNav(["changelog"])).toBe("changelog");
  });
});
