import { apiUrl } from "@mobile/lib/apiUrl";

export function buildWorkImageUrl(annictWorkId: number): string {
  return `${apiUrl.replace(/\/+$/, "")}/images/works/${annictWorkId}`;
}
