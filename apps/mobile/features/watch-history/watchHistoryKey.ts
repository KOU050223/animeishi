export const WATCH_HISTORY_QUERY_KEY = ["watch-histories"] as const;

export const WATCH_HISTORY_WRITE_SCOPE = "watch-history-write";

const WATCH_HISTORY_WRITE_MUTATION_KEY = ["watch-history", "write"] as const;

export const watchHistoryUserMutationKey = (userId: string | null) =>
  [...WATCH_HISTORY_WRITE_MUTATION_KEY, userId ?? "signed-out"] as const;
