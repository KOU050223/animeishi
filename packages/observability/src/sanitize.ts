export const SENSITIVE_HEADERS: readonly string[] = [
  "authorization",
  "x-annict-token",
  "cookie",
  "set-cookie",
];

const FILTERED = "[Filtered]";

export function sanitizeHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = SENSITIVE_HEADERS.includes(key.toLowerCase()) ? FILTERED : value;
  }
  return out;
}
