export const PENDING_RETURN_TTL_MS = 60 * 60 * 1000;

const PROFILE_PATH = /^\/user\/([A-Za-z0-9_-]+)$/;
const SHARE_PATH =
  /^\/share\/(tier-lists|work-lists|watch-history)\/([A-Za-z0-9_-]+)$/;
const SEASON_PATH = /^\/season\/(\d{4}(?:-(?:winter|spring|summer|autumn))?)$/;

export type GuestCtaReturnHref =
  | { pathname: "/user/[uid]"; params: { uid: string } }
  | { pathname: "/share/tier-lists/[token]"; params: { token: string } }
  | { pathname: "/share/work-lists/[token]"; params: { token: string } }
  | { pathname: "/share/watch-history/[token]"; params: { token: string } }
  | { pathname: "/season/[season]"; params: { season: string } };

export function isReturnablePath(path: string): boolean {
  return toReturnHref(path) !== null;
}

export function toReturnHref(path: string): GuestCtaReturnHref | null {
  const uid = PROFILE_PATH.exec(path)?.[1];
  if (uid) return { pathname: "/user/[uid]", params: { uid } };
  const season = SEASON_PATH.exec(path)?.[1];
  if (season) return { pathname: "/season/[season]", params: { season } };
  const share = SHARE_PATH.exec(path);
  const kind = share?.[1];
  const token = share?.[2];
  if (!kind || !token) return null;
  switch (kind) {
    case "tier-lists":
      return { pathname: "/share/tier-lists/[token]", params: { token } };
    case "work-lists":
      return { pathname: "/share/work-lists/[token]", params: { token } };
    case "watch-history":
      return { pathname: "/share/watch-history/[token]", params: { token } };
    default:
      return null;
  }
}

export function profileReturnPath(uid: string): string | null {
  const path = `/user/${uid}`;
  return isReturnablePath(path) ? path : null;
}

/** 未ログインで見られる共有画面・公開シーズン画面のパスなら戻り先として返す */
export function guestBrowseReturnPath(pathname: string): string | null {
  return SHARE_PATH.test(pathname) || SEASON_PATH.test(pathname)
    ? pathname
    : null;
}

export function returnSource(path: string): "profile" | "share" | "season" {
  if (path.startsWith("/share/")) return "share";
  if (path.startsWith("/season/")) return "season";
  return "profile";
}

type PendingReturnRecord = { path: string; savedAt: number };

export function serializePendingReturn(path: string, now: number): string {
  const record: PendingReturnRecord = { path, savedAt: now };
  return JSON.stringify(record);
}

export function parsePendingReturn(
  raw: string | null,
  now: number,
): string | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const { path, savedAt } = parsed as Partial<PendingReturnRecord>;
  if (typeof path !== "string" || typeof savedAt !== "number") return null;
  if (!isReturnablePath(path)) return null;
  if (now - savedAt < 0 || now - savedAt > PENDING_RETURN_TTL_MS) return null;
  return path;
}
