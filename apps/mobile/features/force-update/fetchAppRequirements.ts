import { apiClient, apiFetch, readOkJson } from "@mobile/lib/api";

const TIMEOUT_MS = 10_000;

export async function fetchMinAppVersion(): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await apiClient.app.requirements.$get(
      {},
      {
        fetch: apiFetch({
          allowGuest: true,
          errorMessage: "アプリの動作要件を取得できませんでした",
        }),
        init: { signal: controller.signal },
      },
    );
    const body = await readOkJson(res);
    return body.minAppVersion;
  } finally {
    clearTimeout(timeout);
  }
}
