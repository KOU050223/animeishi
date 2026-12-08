export const TAG_KEYS = {
  app: "app",
  runtime: "runtime",
  platform: "platform",
  feature: "feature",
  errorKind: "error.kind",
  requestId: "requestId",
} as const;

export type ErrorKind = "auth" | "annict" | "db" | "validation" | "upstream" | "unknown";
