export const ANNICT_GRAPHQL_ENDPOINT = "https://api.annict.com/graphql";

export class AnnictApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly detail?: unknown,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AnnictApiError";
  }
}

export class AnnictBudgetExhaustedError extends AnnictApiError {
  constructor() {
    super("Subrequest budget exhausted", 0);
    this.name = "AnnictBudgetExhaustedError";
  }
}

type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

export function requireAnnictNodes<T>(
  nodes: readonly (T | null)[] | null | undefined,
  context: string,
): T[] {
  if (nodes == null || nodes.some((n) => n == null)) {
    throw new AnnictApiError(
      `Annict ${context} returned incomplete nodes`,
      502,
    );
  }
  return nodes as T[];
}

export async function annictFetch(
  fetchImpl: typeof fetch,
  input: string,
  init: RequestInit,
  context: string,
): Promise<Response> {
  try {
    return await fetchImpl(input, init);
  } catch (err) {
    if (err instanceof AnnictApiError) throw err;
    throw new AnnictApiError(`Annict ${context} request failed`, 0, err);
  }
}

export async function annictParseJson<T>(
  res: Response,
  context: string,
): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch (err) {
    throw new AnnictApiError(
      `Annict ${context} returned invalid JSON`,
      res.status,
      err,
    );
  }
}

export async function annictGraphQL<T>(
  accessToken: string,
  query: string,
  variables: Record<string, unknown> = {},
  fetchImpl: typeof fetch = fetch,
  isToleratedError?: (error: { message: string }) => boolean,
): Promise<T> {
  const res = await annictFetch(
    fetchImpl,
    ANNICT_GRAPHQL_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ query, variables }),
    },
    "GraphQL",
  );

  if (!res.ok) {
    throw new AnnictApiError(
      `Annict GraphQL request failed (${res.status})`,
      res.status,
      await safeReadText(res),
      readRetryAfterSeconds(res),
    );
  }

  const json = await annictParseJson<GraphQLResponse<T>>(res, "GraphQL");
  const tolerated =
    isToleratedError !== undefined &&
    json.data !== undefined &&
    json.data !== null &&
    (json.errors ?? []).every(isToleratedError);
  if (json.errors?.length && !tolerated) {
    throw new AnnictApiError(
      json.errors.map((e) => e.message).join("; "),
      res.status,
      json.errors,
    );
  }
  if (json.data === undefined) {
    throw new AnnictApiError("Annict GraphQL returned no data", res.status);
  }
  return json.data;
}

function readRetryAfterSeconds(res: Response): number | undefined {
  const value = res.headers.get("Retry-After");
  if (value === null) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? seconds : undefined;
}

export async function safeReadText(res: Response): Promise<string | undefined> {
  try {
    return await res.text();
  } catch {
    return undefined;
  }
}
