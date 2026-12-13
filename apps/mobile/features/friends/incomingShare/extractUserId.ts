import { isValidUserId } from "@mobile/features/friends/qrParser";

const PRODUCTION_WEB_BASE_URL = "https://animeishi.uomi.dev";

export function extractUserIdFromSharedText(
  raw: string | null | undefined,
  webBaseUrl: string | null | undefined = process.env.EXPO_PUBLIC_WEB_URL,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const effectiveWebBaseUrl = webBaseUrl || PRODUCTION_WEB_BASE_URL;

  for (const token of trimmed.split(/\s+/)) {
    const userId = extractFromCandidate(token, effectiveWebBaseUrl);
    if (userId) return userId;
  }
  return null;
}

function extractFromCandidate(
  input: string,
  webBaseUrl: string | null | undefined,
): string | null {
  if (isValidUserId(input)) return input;

  const url = tryParseUrl(input);
  if (!url) return null;

  if (url.protocol === "animeishi:") {
    return extractFromSchemeUrl(url);
  }

  if ((url.protocol === "https:" || url.protocol === "http:") && webBaseUrl) {
    const base = tryParseUrl(webBaseUrl);
    if (base && url.host === base.host) {
      return extractUserPathSegment(url);
    }
  }
  return null;
}

function extractFromSchemeUrl(url: URL): string | null {
  const segments = [url.hostname, ...url.pathname.split("/")].filter(Boolean);
  const candidate =
    segments.length === 1
      ? segments[0]
      : segments.length === 2 && segments[0] === "user"
        ? segments[1]
        : null;
  return candidate && isValidUserId(candidate) ? candidate : null;
}

function extractUserPathSegment(url: URL): string | null {
  const segments = url.pathname.split("/").filter(Boolean);
  const [first, second] = segments;
  if (segments.length !== 2 || first !== "user" || second === undefined) {
    return null;
  }
  const candidate = safeDecode(second);
  return isValidUserId(candidate) ? candidate : null;
}

function tryParseUrl(input: string): URL | null {
  try {
    return new URL(input);
  } catch {
    return null;
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
