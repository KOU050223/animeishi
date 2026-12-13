export function buildAnnictAuthHeader(): Promise<Record<string, string>> {
  throw new Error(
    "buildAnnictAuthHeader: プラットフォーム実装が解決されていません（.native / .web）",
  );
}
