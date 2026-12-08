import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import { apiClient, apiFetch } from "@/lib/api";
import { exchangeRecordQueries } from "@/lib/queries/exchangeRecords";
import type { ExchangeRecordCreateResponse } from "@/lib/queries/exchangeRecords";

export type { ExchangeRecordItem } from "@/lib/queries/exchangeRecords";

export type ExchangeRecordUpdate = {
  placeName: string | null;
  eventName: string | null;
};

export const EXCHANGE_RECORDS_QUERY_KEY = exchangeRecordQueries.all;
const exchangeRecordsQueryKey = exchangeRecordQueries.key;

export function useExchangeRecords() {
  const { isSignedIn, userId } = useAuth();

  return useQuery({
    ...exchangeRecordQueries.list.query({ userId: userId ?? null }),
    enabled: !!isSignedIn && !!userId,
  });
}

export function useExchangeRecordsForFriend(friendId: string | undefined) {
  const { data, ...rest } = useExchangeRecords();
  const records = (data ?? []).filter((r) => r.friendId === friendId);
  return { data: records, ...rest };
}

export function useCreateExchangeRecord() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      friendId: string;
      record: ExchangeRecordUpdate;
    }) => {
      const res = await apiClient.me["exchange-records"].$post(
        {
          json: { friendId: input.friendId, ...input.record },
        },
        {
          fetch: apiFetch({
            errorMessage: "交換記録の追加に失敗しました",
          }),
        },
      );
      return res.json() as Promise<ExchangeRecordCreateResponse>;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: exchangeRecordsQueryKey(userId ?? ""),
      });
    },
  });
}

export function useUpdateExchangeRecord() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      recordId: number;
      update: ExchangeRecordUpdate;
    }) => {
      const res = await apiClient.me["exchange-records"][":recordId"].$put(
        {
          param: { recordId: String(input.recordId) },
          json: input.update,
        },
        {
          fetch: apiFetch({
            errorMessage: "交換記録の保存に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: exchangeRecordsQueryKey(userId ?? ""),
      });
    },
  });
}

export function useDeleteExchangeRecord() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (recordId: number) => {
      const res = await apiClient.me["exchange-records"][":recordId"].$delete(
        { param: { recordId: String(recordId) } },
        {
          fetch: apiFetch({
            errorMessage: "交換記録の削除に失敗しました",
          }),
        },
      );
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: exchangeRecordsQueryKey(userId ?? ""),
      });
    },
  });
}
