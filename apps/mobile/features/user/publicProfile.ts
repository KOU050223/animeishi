import { apiUrl } from "@mobile/lib/apiUrl";
import { ApiRequestError } from "@mobile/lib/apiError";
import type { SocialLink } from "@mobile/features/social-links/socialLinks";

export type NowWatching = {
  annictWorkId: number;
  annictEpisodeId: number;
  title: string;
  titleEn: string | null;
  seasonName: string | null;
  seasonYear: number | null;
  hostedImageUrl: string | null;
  recordedAt: string;
};

export type PublicProfile = {
  id: string;
  username: string;
  bio: string | null;
  favoriteQuote: string | null;
  profileImageUrl: string | null;
  meishiSnapshotUrl: string | null;
  genres: string[];
  nowWatching: NowWatching | null;
  socialLinks: SocialLink[];
};

export const PUBLIC_PROFILE_QUERY_KEY = ["public-profile"] as const;
export const publicProfileQueryKey = (uid: string, viewerId?: string | null) =>
  [...PUBLIC_PROFILE_QUERY_KEY, uid, viewerId ?? "guest"] as const;

export async function fetchPublicProfile(
  uid: string,
  token: string | null,
): Promise<PublicProfile> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let res: Response;
  try {
    res = await fetch(`${apiUrl}/user/${uid}`, {
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
  if (res.status === 404) throw new ApiRequestError(404, "not_found");
  if (!res.ok) throw new ApiRequestError(res.status, "fetch_error");
  return res.json() as Promise<PublicProfile>;
}
