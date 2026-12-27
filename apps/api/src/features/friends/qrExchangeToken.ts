const encoder = new TextEncoder();

export const QR_EXCHANGE_TOKEN_TTL_SEC = 300;

export const OFFLINE_EXCHANGE_TOKEN_TTL_SEC = 24 * 60 * 60;

const QR_EXCHANGE_PURPOSE = "animeishi-qr-exchange-v1";
const OFFLINE_EXCHANGE_PURPOSE = "animeishi-qr-exchange-offline-v1";

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const buf = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return new Uint8Array(buf);
}

const message = (purpose: string, userId: string, exp: number) =>
  `${purpose}:${userId}:${exp}`;

async function issueToken(
  secret: string,
  purpose: string,
  userId: string,
  ttlSec: number,
  nowSec: number,
): Promise<{ token: string; expiresAt: number }> {
  const exp = nowSec + ttlSec;
  const sig = await hmac(secret, message(purpose, userId, exp));
  return { token: `${exp}.${base64url(sig)}`, expiresAt: exp };
}

export async function issueQrExchangeToken(
  secret: string,
  userId: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: number }> {
  return issueToken(
    secret,
    QR_EXCHANGE_PURPOSE,
    userId,
    QR_EXCHANGE_TOKEN_TTL_SEC,
    nowSec,
  );
}

export async function issueOfflineExchangeToken(
  secret: string,
  userId: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: number }> {
  return issueToken(
    secret,
    OFFLINE_EXCHANGE_PURPOSE,
    userId,
    OFFLINE_EXCHANGE_TOKEN_TTL_SEC,
    nowSec,
  );
}

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function verifyToken(
  secret: string,
  purpose: string,
  userId: string,
  token: string | undefined,
  nowSec: number,
): Promise<boolean> {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const exp = Number(token.slice(0, dot));
  if (
    !Number.isSafeInteger(exp) ||
    exp <= nowSec ||
    token.indexOf(".", dot + 1) >= 0
  ) {
    return false;
  }
  const sigB64 = token.slice(dot + 1);
  let actual: Uint8Array;
  try {
    const bin = atob(sigB64.replace(/-/g, "+").replace(/_/g, "/"));
    actual = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) actual[i] = bin.charCodeAt(i);
  } catch {
    return false;
  }
  const expected = await hmac(secret, message(purpose, userId, exp));
  return safeEqual(actual, expected);
}

export async function verifyQrExchangeToken(
  secret: string,
  userId: string,
  token: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  return verifyToken(secret, QR_EXCHANGE_PURPOSE, userId, token, nowSec);
}

export async function verifyOfflineExchangeToken(
  secret: string,
  userId: string,
  token: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  return verifyToken(secret, OFFLINE_EXCHANGE_PURPOSE, userId, token, nowSec);
}

/**
 * friends: 交換した相手に渡す（「交換した相手だけ」の名刺にだけ効く）
 * owner: 本人に渡す（非公開にした名刺も見られる）
 */
type MeishiViewer = "friends" | "owner";
const MEISHI_VIEW_PURPOSE: Record<MeishiViewer, string> = {
  friends: "animeishi-meishi-view-v1",
  owner: "animeishi-meishi-owner-view-v1",
};
const DAY_SEC = 24 * 60 * 60;

/**
 * 「交換した相手だけ」の名刺画像は認証なしの画像リクエストで取りに来るので、
 * 見てよい相手にだけ署名付き URL を渡す。期限を日の境目に揃え、同じ日のあいだは
 * URL が変わらないようにして画像キャッシュを効かせる。
 */
export async function issueMeishiViewToken(
  secret: string,
  ownerId: string,
  viewer: MeishiViewer,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const exp = (Math.floor(nowSec / DAY_SEC) + 2) * DAY_SEC;
  const sig = await hmac(
    secret,
    message(MEISHI_VIEW_PURPOSE[viewer], ownerId, exp),
  );
  return `${exp}.${base64url(sig)}`;
}

export async function verifyMeishiViewToken(
  secret: string,
  ownerId: string,
  token: string | undefined,
  viewer: MeishiViewer,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  return verifyToken(
    secret,
    MEISHI_VIEW_PURPOSE[viewer],
    ownerId,
    token,
    nowSec,
  );
}
