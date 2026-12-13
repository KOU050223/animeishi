import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { friendQueries } from "@mobile/lib/queries/friends";

const friendNoteQueryKey = friendQueries.note.key;

export function useFriendNote(
  friendId: string | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...friendQueries.note.query({ userId: userId ?? null, friendId }),
    enabled: enabled && !!isSignedIn && !!userId && !!friendId,
  });
}

export function useSaveFriendNote() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { friendId: string; body: string }) => {
      const res = await apiClient.me.friends[":friendId"].note.$put(
        { param: { friendId: input.friendId }, json: { body: input.body } },
        {
          fetch: apiFetch({
            errorMessage: "メモの保存に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: (_data, input) => {
      void queryClient.invalidateQueries({
        queryKey: friendNoteQueryKey(userId ?? "", input.friendId),
      });
    },
  });
}
