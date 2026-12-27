export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 20;
export const HANDLE_PATTERN = /^[a-z0-9_]+$/;

// ハンドルはルート直下の 1 セグメントに置くため、現在・将来の静的ルートと
// インフラ用のパスを使えないようにする。apps/mobile/app のトップレベル
// 静的ルートはテストでこの一覧との一致を確認する。
export const RESERVED_HANDLES = [
  "_expo",
  "_sitemap",
  "about",
  "achievements",
  "activity",
  "admin",
  "api",
  "analysis",
  "anime-list",
  "annict",
  "app",
  "assets",
  "auth",
  "blocked-users",
  "card",
  "changelog",
  "danime-import",
  "danime-import-review",
  "delete-account",
  "dev",
  "edit",
  "explore",
  "favorites",
  "feedback",
  "forgot-password",
  "friends",
  "handle-setup",
  "help",
  "hiroba",
  "home",
  "icons",
  "incoming-share",
  "library",
  "login",
  "me",
  "meishi",
  "meishicho",
  "new",
  "notification-settings",
  "notifications",
  "null",
  "onboarding",
  "organizations",
  "passkey-prompt",
  "people",
  "privacy",
  "profile",
  "profile-edit",
  "public-tier-list",
  "public-work-list",
  "qr",
  "qr-exchange",
  "register",
  "root",
  "search",
  "season",
  "season-best",
  "settings",
  "share",
  "sign-in",
  "sign-up",
  "signup",
  "social",
  "social-links",
  "sso-callback",
  "static",
  "support",
  "system",
  "terms",
  "test",
  "thanks",
  "tier-list",
  "tier-lists",
  "undefined",
  "user",
  "users",
  "watch-history",
  "welcome",
  "work",
  "work-list",
  "work-lists",
] as const;

const reservedHandleSet = new Set<string>(RESERVED_HANDLES);

export type HandleValidationErrorCode =
  | "handle_required"
  | "handle_too_short"
  | "handle_too_long"
  | "handle_invalid_chars"
  | "handle_reserved";

export function validateHandle(
  value: string,
): { ok: true } | { ok: false; code: HandleValidationErrorCode } {
  if (value.length === 0) return { ok: false, code: "handle_required" };
  if (value.length < HANDLE_MIN_LENGTH) return { ok: false, code: "handle_too_short" };
  if (value.length > HANDLE_MAX_LENGTH) return { ok: false, code: "handle_too_long" };
  if (!HANDLE_PATTERN.test(value)) return { ok: false, code: "handle_invalid_chars" };
  if (reservedHandleSet.has(value)) return { ok: false, code: "handle_reserved" };
  return { ok: true };
}
