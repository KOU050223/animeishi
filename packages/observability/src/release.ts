export const RELEASE_NAMES = {
  api: "animeishi-api",
  mobile: "animeishi-mobile",
} as const;

export type ObservabilityApp = keyof typeof RELEASE_NAMES;

export function buildRelease(app: ObservabilityApp, versionId: string): string {
  return `${RELEASE_NAMES[app]}@${versionId}`;
}
