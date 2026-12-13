export type AllowedOriginsPolicy =
  | { kind: "allow_all_for_dev" }
  | { kind: "allowlist"; origins: readonly string[] };

export function parseAllowedOrigins(
  raw: string | undefined,
): AllowedOriginsPolicy {
  const origins = (raw ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return origins.length === 0
    ? { kind: "allow_all_for_dev" }
    : { kind: "allowlist", origins };
}

export function resolveAllowedOrigin(
  origin: string,
  policy: AllowedOriginsPolicy,
): string | null {
  if (policy.kind === "allow_all_for_dev") return origin;

  for (const entry of policy.origins) {
    if (entry.startsWith("*")) {
      const suffix = entry.slice(1);
      if (origin.endsWith(suffix)) return origin;
    } else if (entry === origin) {
      return origin;
    }
  }

  return null;
}
