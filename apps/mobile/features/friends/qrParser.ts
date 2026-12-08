const CLERK_ID_PATTERN = /^user_[0-9A-Za-z]+$/;

const LEGACY_UID_PATTERN = /^[0-9A-Za-z]{28}$/;

export function isValidUserId(value: string): boolean {
  return CLERK_ID_PATTERN.test(value) || LEGACY_UID_PATTERN.test(value);
}

export function parseUserIdFromQr(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (isValidUserId(trimmed)) return trimmed;

  const candidate = extractFromUrlLike(trimmed);
  if (candidate && isValidUserId(candidate)) return candidate;

  return null;
}

const QR_TOKEN_PARAM = "qt";

const QR_OFFLINE_TOKEN_PARAM = "ot";
const QR_MINI_MEISHI_PARAM = "mc";

export type MiniMeishi = {
  username?: string | undefined;
  avatarUrl?: string | undefined;
};

export type QrPayload = {
  userId: string;
  qrToken?: string | undefined;
  offlineToken?: string | undefined;
  miniMeishi?: MiniMeishi | undefined;
};

function extractParam(raw: string, name: string): string | undefined {
  return raw.match(new RegExp(`[?&]${name}=([^&#\\s]+)`))?.[1];
}

function decodeBase64Url(value: string): string | null {
  try {
    const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
    return atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
}

export function encodeMiniMeishi(miniMeishi: MiniMeishi): string | null {
  const payload: { username?: string; avatarUrl?: string } = {};
  if (miniMeishi.username) payload.username = miniMeishi.username;
  if (miniMeishi.avatarUrl) payload.avatarUrl = miniMeishi.avatarUrl;
  if (!payload.username && !payload.avatarUrl) return null;
  // btoa は Latin-1 しか受け付けないため UTF-8 へエスケープしてから渡す
  // （日本語のユーザー名を載せるため。decodeURIComponent は不正列で
  // URIError を投げるが、ここで作るのは必ず有効なエスケープ列）。
  const bin = unescape(encodeURIComponent(JSON.stringify(payload)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeMiniMeishi(encoded: string): MiniMeishi | undefined {
  const bin = decodeBase64Url(encoded);
  if (bin === null) return undefined;
  try {
    const value: unknown = JSON.parse(decodeURIComponent(escape(bin)));
    if (typeof value !== "object" || value === null) return undefined;
    const record = value as Record<string, unknown>;
    const miniMeishi: MiniMeishi = {};
    if (typeof record.username === "string") {
      miniMeishi.username = record.username;
    }
    if (typeof record.avatarUrl === "string") {
      miniMeishi.avatarUrl = record.avatarUrl;
    }
    return miniMeishi.username || miniMeishi.avatarUrl ? miniMeishi : undefined;
  } catch {
    return undefined;
  }
}

export function buildQrExchangeUrl(
  shareUrl: string,
  params: {
    qt?: string | undefined;
    ot?: string | null | undefined;
    miniMeishi?: MiniMeishi | undefined;
    includeOfflineWithQt?: boolean | undefined;
  },
): string {
  const query: string[] = [];
  if (params.qt) {
    query.push(`${QR_TOKEN_PARAM}=${encodeURIComponent(params.qt)}`);
  }
  if (params.ot && (!params.qt || params.includeOfflineWithQt)) {
    query.push(`${QR_OFFLINE_TOKEN_PARAM}=${encodeURIComponent(params.ot)}`);
  }
  if (query.length > 0 && params.miniMeishi) {
    const mc = encodeMiniMeishi(params.miniMeishi);
    if (mc) query.push(`${QR_MINI_MEISHI_PARAM}=${mc}`);
  }
  return query.length > 0 ? `${shareUrl}?${query.join("&")}` : shareUrl;
}

export function parseQrPayload(
  raw: string | null | undefined,
): QrPayload | null {
  const userId = parseUserIdFromQr(raw);
  if (!userId || !raw) return null;

  const qtRaw = extractParam(raw, QR_TOKEN_PARAM);
  let qrToken: string | undefined;
  if (qtRaw) {
    try {
      qrToken = decodeURIComponent(qtRaw);
    } catch {
      return null;
    }
  }

  const otRaw = extractParam(raw, QR_OFFLINE_TOKEN_PARAM);
  let offlineToken: string | undefined;
  if (otRaw) {
    try {
      offlineToken = decodeURIComponent(otRaw);
    } catch {
      offlineToken = undefined;
    }
  }
  let miniMeishi: MiniMeishi | undefined;
  const mcRaw = extractParam(raw, QR_MINI_MEISHI_PARAM);
  if (mcRaw) {
    try {
      miniMeishi = decodeMiniMeishi(decodeURIComponent(mcRaw));
    } catch {
      miniMeishi = undefined;
    }
  }

  return { userId, qrToken, offlineToken, miniMeishi };
}

function extractFromUrlLike(input: string): string | null {
  const withoutQuery = input.split(/[?#]/, 1)[0] ?? "";

  const schemeStripped = withoutQuery.replace(
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//,
    "",
  );

  const segments = schemeStripped.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  const userIdx = segments.lastIndexOf("user");
  if (userIdx >= 0 && userIdx + 1 < segments.length) {
    return segments[userIdx + 1] ?? null;
  }

  return segments[segments.length - 1] ?? null;
}
