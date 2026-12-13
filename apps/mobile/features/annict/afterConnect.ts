import type { QueryClient } from "@tanstack/react-query";
import { workQueries } from "@mobile/lib/queries/works";

export async function refetchWorksAfterAnnictConnect(
  queryClient: QueryClient,
): Promise<void> {
  await queryClient.cancelQueries({ queryKey: workQueries.detail.all });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: workQueries.detail.all }),
    queryClient.invalidateQueries({
      predicate: (query) => query.state.status === "error",
    }),
  ]);
}
