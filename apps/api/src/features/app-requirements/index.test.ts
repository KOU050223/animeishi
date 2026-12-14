import { describe, expect, it } from "vitest";
import { appRequirements } from "@api/features/app-requirements";

async function fetchRequirements(env: { MIN_APP_VERSION?: string }) {
  const res = await appRequirements.request("/requirements", {}, env);
  expect(res.status).toBe(200);
  return res.json<{ minAppVersion: string | null }>();
}

describe("GET /app/requirements", () => {
  it("MIN_APP_VERSION を最低版として返す", async () => {
    expect(await fetchRequirements({ MIN_APP_VERSION: "1.2.3" })).toEqual({
      minAppVersion: "1.2.3",
    });
  });

  it("未設定のときは null を返す", async () => {
    expect(await fetchRequirements({})).toEqual({ minAppVersion: null });
    expect(await fetchRequirements({ MIN_APP_VERSION: "" })).toEqual({
      minAppVersion: null,
    });
  });

  it("semver でない値は誤設定として null を返し、全員を止めない", async () => {
    expect(await fetchRequirements({ MIN_APP_VERSION: "1.0" })).toEqual({
      minAppVersion: null,
    });
    expect(await fetchRequirements({ MIN_APP_VERSION: "v1.0.0" })).toEqual({
      minAppVersion: null,
    });
    expect(await fetchRequirements({ MIN_APP_VERSION: "02.0.0" })).toEqual({
      minAppVersion: null,
    });
    expect(await fetchRequirements({ MIN_APP_VERSION: "0.0.0" })).toEqual({
      minAppVersion: "0.0.0",
    });
  });
});
