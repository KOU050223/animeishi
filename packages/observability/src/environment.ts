export type AppEnvironment = "production" | "preview" | "development";

const APP_ENVIRONMENTS: readonly AppEnvironment[] = ["production", "preview", "development"];

export function resolveEnvironment(raw: string | undefined): AppEnvironment {
  return APP_ENVIRONMENTS.includes(raw as AppEnvironment) ? (raw as AppEnvironment) : "development";
}
