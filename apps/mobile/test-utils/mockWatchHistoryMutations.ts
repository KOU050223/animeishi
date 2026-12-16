export type FakeWatchMutation = {
  mutationId: number;
  state: {
    context: unknown;
    status: "pending" | "success" | "error" | "idle";
    submittedAt: number;
    variables: unknown;
  };
  options: { mutationKey: unknown[] };
};

let mutations: FakeWatchMutation[] = [];
let sequence = 0;
let completionSequence = 0;

export function registerWatchMutation({
  variables,
  context,
  request,
}: {
  variables: { annictWorkId: number; data?: unknown } | number;
  context: unknown;
  request: Promise<unknown>;
}) {
  const annictWorkId =
    typeof variables === "number" ? variables : variables.annictWorkId;
  const mutationId = ++sequence;
  const mutation: FakeWatchMutation = {
    mutationId,
    state: {
      context,
      status: "pending",
      submittedAt: mutationId,
      variables,
    },
    options: {
      mutationKey: [
        "watch-history",
        "write",
        "user_test",
        annictWorkId,
        typeof variables === "number" ? "delete" : "upsert",
      ],
    },
  };
  mutations.push(mutation);
  const complete = () => {
    if (typeof context === "object" && context !== null) {
      (context as { completedAt?: number }).completedAt =
        ++completionSequence * 10;
    }
  };
  return request.then(
    (value) => {
      mutation.state.status = "success";
      complete();
      return value;
    },
    (error: unknown) => {
      mutation.state.status = "error";
      complete();
      throw error;
    },
  );
}

export function selectWatchMutations({
  filters,
  select,
}: {
  filters?: {
    mutationKey?: readonly unknown[];
    predicate?: (mutation: FakeWatchMutation) => boolean;
    status?: FakeWatchMutation["state"]["status"];
  };
  select?: (mutation: FakeWatchMutation) => unknown;
}) {
  const matched = mutations.filter((mutation) => {
    if (
      filters?.mutationKey &&
      !filters.mutationKey.every((part, index) =>
        Object.is(part, mutation.options.mutationKey[index]),
      )
    ) {
      return false;
    }
    if (filters?.status && mutation.state.status !== filters.status) {
      return false;
    }
    return filters?.predicate ? filters.predicate(mutation) : true;
  });
  return matched.map((mutation) =>
    select ? select(mutation) : mutation.state,
  );
}

export function removeWatchMutation(mutationId: number) {
  mutations = mutations.filter(
    (mutation) => mutation.mutationId !== mutationId,
  );
}

export function resetWatchMutations() {
  mutations = [];
  sequence = 0;
  completionSequence = 0;
}
