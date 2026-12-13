export const PENDING_RETURN_TTL_MS = 60 * 60 * 1000;

const RETURNABLE_PATH = /^\/user\/([A-Za-z0-9_-]+)$/;

export type GuestCtaReturnHref = {
  pathname: "/user/[uid]";
  params: { uid: string };
};

export function isReturnablePath(path: string): boolean {
  return RETURNABLE_PATH.test(path);
}

export function toReturnHref(path: string): GuestCtaReturnHref | null {
  const uid = RETURNABLE_PATH.exec(path)?.[1];
  if (!uid) return null;
  return { pathname: "/user/[uid]", params: { uid } };
}

export function profileReturnPath(uid: string): string | null {
  const path = `/user/${uid}`;
  return isReturnablePath(path) ? path : null;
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
