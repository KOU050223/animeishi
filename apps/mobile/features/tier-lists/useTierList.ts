import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";
import { PUBLIC_TIER_LISTS_KEY } from "./usePublicTierLists";
import { tierListQueries } from "@mobile/lib/queries/tierLists";
import type {
  SavedTierListResponse,
  TierListScope,
} from "@mobile/lib/queries/tierLists";
import type { TierListKind } from "./useMergedTierLists";
import type { TierRow } from "./types";

export function useMyTierLists() {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...tierListQueries.list.query(),
    enabled: !!isSignedIn,
  });
}

export function useSavedTierList(scope: TierListScope | null) {
  const { isSignedIn } = useAuth();

  return useQuery({
    ...tierListQueries.saved.query(scope ?? { kind: "custom" as const, id: 0 }),
    enabled: !!isSignedIn && scope !== null,
  });
}

export type SaveTierListInput = {
  id?: number | undefined;
  kind: TierListKind;
  season?: string | undefined;
  annictWorkId?: number | undefined;
  title: string;
  description?: string | null;
  isPublic?: boolean;
  tiers: TierRow[];
  items: (
    | { annictWorkId: number; tierKey: string }
    | { annictCharacterId: number; tierKey: string }
  )[];
};

function tierListTarget(
  input: SaveTierListInput,
):
  | { kind: "season"; season: string }
  | { kind: "character"; annictWorkId: number }
  | { kind: "custom" } {
  switch (input.kind) {
    case "season":
      if (input.season === undefined) throw new Error("season is required");
      return { kind: "season", season: input.season };
    case "character":
      if (input.annictWorkId === undefined) {
        throw new Error("annictWorkId is required");
      }
      return { kind: "character", annictWorkId: input.annictWorkId };
    case "custom":
      return { kind: "custom" };
  }
}

export function useSaveTierList(_scope: TierListScope | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: SaveTierListInput) => {
      const fetch = apiFetch({
        errorMessage: "tier 表の保存に失敗しました",
      });
      const res = input.id
        ? await apiClient.me["tier-lists"][":id"].$put(
            {
              param: { id: String(input.id) },
              json: {
                title: input.title,
                description: input.description,
                isPublic: input.isPublic,
                tiers: input.tiers,
                items: input.items,
              },
            },
            { fetch },
          )
        : await apiClient.me["tier-lists"].$post(
            {
              json: {
                ...tierListTarget(input),
                title: input.title,
                description: input.description,
                isPublic: input.isPublic,
                tiers: input.tiers,
                items: input.items,
              },
            },
            { fetch },
          );
      return readOkJson(res);
    },
    onSuccess: (data, input) => {
      const savedScope: TierListScope | null =
        input.kind === "season"
          ? input.season != null || data.season != null
            ? { kind: "season", season: (input.season ?? data.season)! }
            : null
          : input.kind === "character"
            ? input.annictWorkId != null || data.annictWorkId != null
              ? {
                  kind: "character",
                  annictWorkId: (input.annictWorkId ?? data.annictWorkId)!,
                }
              : null
            : { kind: "custom", id: data.id };
      if (savedScope) {
        queryClient.setQueryData(tierListQueries.saved.key(savedScope), data);
      }
      if (savedScope?.kind !== "custom") {
        queryClient.setQueryData(
          tierListQueries.saved.key({ kind: "custom", id: data.id }),
          data,
        );
      }
      void queryClient.invalidateQueries({
        queryKey: tierListQueries.list.all,
      });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_TIER_LISTS_KEY });
    },
  });
}

export function useShareTierList(scope: TierListScope | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: number) => {
      const res = await apiClient.me["tier-lists"][":id"].share.$post(
        { param: { id: String(id) } },
        {
          fetch: apiFetch({
            errorMessage: "共有リンクの発行に失敗しました",
          }),
        },
      );
      return readOkJson(res);
    },
    onSuccess: (data) => {
      if (!scope) return;
      queryClient.setQueryData(
        tierListQueries.saved.key(scope),
        (prev: SavedTierListResponse | null | undefined) =>
          prev ? { ...prev, shareToken: data.shareToken } : prev,
      );
      void queryClient.invalidateQueries({
        queryKey: tierListQueries.list.all,
      });
    },
  });
}

export function useDeleteTierList() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { id: number; scope?: TierListScope }) => {
      const res = await apiClient.me["tier-lists"][":id"].$delete(
        { param: { id: String(input.id) } },
        {
          fetch: apiFetch({
            errorMessage: "tier 表の削除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, input) => {
      queryClient.removeQueries({
        queryKey: tierListQueries.saved.key({
          kind: "custom",
          id: input.id,
        }),
      });
      if (input.scope) {
        queryClient.removeQueries({
          queryKey: tierListQueries.saved.key(input.scope),
        });
      }
      void queryClient.invalidateQueries({
        queryKey: tierListQueries.list.all,
      });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_TIER_LISTS_KEY });
    },
  });
}
