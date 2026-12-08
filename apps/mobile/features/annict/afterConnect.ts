import type { QueryClient } from "@tanstack/react-query";

export async function refetchWorksAfterAnnictConnect(
  queryClient: QueryClient,
): Promise<void> {
  await queryClient.cancelQueries({ queryKey: ["works", "detail"] });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["works", "detail"] }),
    queryClient.invalidateQueries({
      predicate: (query) => query.state.status === "error",
    }),
  ]);
}
