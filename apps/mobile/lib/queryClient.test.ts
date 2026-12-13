import { createTestQueryClient } from "@mobile/test-utils/queryClient";
import {
  NOT_PERSISTED_QUERY_META,
  persistDehydrateOptions,
} from "./queryClient";

describe("persistDehydrateOptions", () => {
  async function fetchedQuery(meta?: Record<string, unknown>) {
    const client = createTestQueryClient();
    await client.fetchQuery({
      queryKey: ["sample", meta ?? null],
      queryFn: () => "value",
      ...(meta ? { meta } : {}),
    });
    const query = client.getQueryCache().getAll()[0];
    if (!query) throw new Error("query was not cached");
    return query;
  }

  it("成功したクエリは永続化する", async () => {
    expect(
      persistDehydrateOptions.shouldDehydrateQuery(await fetchedQuery()),
    ).toBe(true);
  });

  it("NOT_PERSISTED_QUERY_META の付いたクエリは永続化しない", async () => {
    expect(
      persistDehydrateOptions.shouldDehydrateQuery(
        await fetchedQuery(NOT_PERSISTED_QUERY_META),
      ),
    ).toBe(false);
  });
});
