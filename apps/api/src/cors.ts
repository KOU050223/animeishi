export function parseAllowedOrigins(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export function resolveAllowedOrigin(
  origin: string,
  allowlist: string[],
): string | null {
  if (allowlist.length === 0) return origin;

  for (const entry of allowlist) {
    if (entry.startsWith("*")) {
      const suffix = entry.slice(1);
      if (origin.endsWith(suffix)) return origin;
    } else if (entry === origin) {
      return origin;
    }
  }

  return null;
}
