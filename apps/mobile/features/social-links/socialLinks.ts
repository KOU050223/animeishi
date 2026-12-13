import { useAuth } from "@clerk/expo";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { publicProfileKeys } from "@mobile/features/user/publicProfile";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { socialLinkQueries } from "@mobile/lib/queries/socialLinks";

export type SocialLinkKind =
  | "x"
  | "pixiv"
  | "fanbox"
  | "dlsite"
  | "dmm"
  | "youtube"
  | "other";
export type SocialLinkVisibility = "public" | "friends" | "private";
export type SocialLinkInput = {
  kind: SocialLinkKind;
  value: string;
  visibility: SocialLinkVisibility;
};
export type SocialLink = SocialLinkInput & { url: string };

export const SOCIAL_LINK_KINDS: SocialLinkKind[] = [
  "x",
  "pixiv",
  "fanbox",
  "dlsite",
  "dmm",
  "youtube",
  "other",
];

export function socialLinkLabel(kind: SocialLinkKind): string {
  switch (kind) {
    case "x":
      return "X";
    case "pixiv":
      return "pixiv";
    case "fanbox":
      return "FANBOX";
    case "dlsite":
      return "DLsite";
    case "dmm":
      return "DMM / FANZA";
    case "youtube":
      return "YouTube";
    case "other":
      return "URL";
  }
}

export function useSocialLinks() {
  const { userId } = useAuth();
  return useQuery({
    ...socialLinkQueries.list.query({ userId }),
    enabled: !!userId,
  });
}

export function useSaveSocialLinks() {
  const { userId } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (items: SocialLinkInput[]) => {
      const res = await apiClient.me["social-links"].$put(
        { json: { items } },
        {
          fetch: apiFetch({
            errorMessage: "SNS リンクの保存に失敗しました",
          }),
        },
      );
      return readOkJson(res);
    },
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: socialLinkQueries.key(userId),
      });
      await client.invalidateQueries({
        queryKey: userId
          ? publicProfileKeys.user(userId)
          : publicProfileKeys.all,
      });
    },
  });
}
