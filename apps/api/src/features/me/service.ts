import {
  AVATAR_PATH_PREFIX,
  MEISHI_ASSET_PATH_PREFIX,
} from "@animeishi/shared";

export const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export {
  MEISHI_ASSET_MAX_BYTES,
  MEISHI_ASSET_PATH_PREFIX,
} from "@animeishi/shared";
const MEISHI_ASSET_KEY_PREFIX = "meishi-assets/";
export const PUBLIC_MEISHI_SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024;
const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
export function isPngData(data: ArrayBuffer): boolean {
  if (data.byteLength < PNG_SIGNATURE.length) return false;
  const head = new Uint8Array(data, 0, PNG_SIGNATURE.length);
  return PNG_SIGNATURE.every((byte, i) => head[i] === byte);
}
export const publicMeishiSnapshotKey = (userId: string) =>
  `${MEISHI_ASSET_KEY_PREFIX}${userId}/public-snapshot.png`;
export function publicMeishiSnapshotUrl(
  requestUrl: string,
  userId: string,
  version: string,
) {
  const url = new URL(requestUrl);
  url.pathname = `${MEISHI_ASSET_PATH_PREFIX}${publicMeishiSnapshotKey(userId)}`;
  url.search = `?v=${encodeURIComponent(version)}`;
  return url.toString();
}
export const MEISHI_ASSET_MAX_PER_USER = 200;

export function avatarKeyFromUrl(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  if (!pathname.startsWith(AVATAR_PATH_PREFIX)) return null;
  try {
    const key = decodeURIComponent(pathname.slice(AVATAR_PATH_PREFIX.length));
    return key.startsWith("avatars/") ? key : null;
  } catch {
    return null;
  }
}

export function meishiAssetKeyFromUrl(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  if (!pathname.startsWith(MEISHI_ASSET_PATH_PREFIX)) return null;
  try {
    const key = decodeURIComponent(
      pathname.slice(MEISHI_ASSET_PATH_PREFIX.length),
    );
    return key.startsWith(MEISHI_ASSET_KEY_PREFIX) ? key : null;
  } catch {
    return null;
  }
}

export function r2ImageResponse(object: R2ObjectBody): Response {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set(
    "cache-control",
    object.key.endsWith("/public-snapshot.png")
      ? "no-store"
      : "public, max-age=31536000, immutable",
  );
  return new Response(object.body, { headers });
}
