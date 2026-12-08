export function buildWorkListShareUrl(
  shareToken: string,
  webBaseUrl: string,
): string {
  return `${webBaseUrl.replace(/\/+$/, "")}/share/work-lists/${encodeURIComponent(shareToken)}`;
}
