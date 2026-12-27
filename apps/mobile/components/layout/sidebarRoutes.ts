export type SidebarNavKey =
  | "home"
  | "library"
  | "hiroba"
  | "meishicho"
  | "card"
  | "settings"
  | "changelog";

const HIDDEN_TOP_SEGMENTS = new Set([
  "(auth)",
  "welcome",
  "onboarding",
  "handle-setup",
  "passkey-prompt",
  "incoming-share",
  "annict",
  "share",
  "tier-list",
  "danime-import",
  "danime-import-review",
  "dev",
]);

export function shouldShowSidebarForSegments(
  segments: readonly string[],
): boolean {
  const first = segments[0];
  if (!first) return false;
  if (HIDDEN_TOP_SEGMENTS.has(first)) return false;
  // 名刺エディタ・全画面名刺ビューアはキャンバス作業のためサイドバーを隠す
  if (first === "meishi" && segments[1] === "edit") return false;
  return true;
}

export function resolveActiveSidebarNav(
  segments: readonly string[],
): SidebarNavKey | null {
  const [first, second] = segments;
  if (!first) return null;

  if (first === "(tabs)") {
    if (second === "(home)" || !second) return "home";
    if (second === "library") return "library";
    if (second === "hiroba") return "hiroba";
    if (second === "meishicho") return "meishicho";
    if (second === "card") return "card";
    return null;
  }

  switch (first) {
    case "activity":
    case "season-best":
      return "home";
    case "anime-list":
    case "watch-history":
    case "favorites":
    case "analysis":
    case "work":
    case "season":
    case "people":
    case "organizations":
      return "library";
    case "tier-lists":
    case "work-lists":
    case "work-list":
    case "public-tier-list":
    case "public-work-list":
      return "hiroba";
    case "friends":
    case "qr-exchange":
    case "qr":
    case "user":
    case "[handle]":
    case "thanks":
      return "meishicho";
    case "achievements":
    case "meishi":
      return "card";
    case "settings":
    case "profile-edit":
    case "notification-settings":
    case "blocked-users":
    case "support":
    case "feedback":
    case "privacy":
    case "terms":
    case "delete-account":
    case "social-links":
    case "social":
    case "profile":
      return "settings";
    case "changelog":
      return "changelog";
    default:
      return null;
  }
}
