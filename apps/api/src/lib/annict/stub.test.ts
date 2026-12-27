import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANNICT_STUB_CODE,
  ANNICT_STUB_LIBRARY,
  ANNICT_STUB_TOKEN,
  ANNICT_STUB_USER_ID,
  annictGraphQL,
  exchangeAnnictCode,
  fetchAnnictLibraryEntries,
  fetchAnnictTokenInfo,
  ANNICT_STUB_UNRECORDED_WORK,
  isAnnictStubAllowed,
  resetAnnictStubState,
  setAnnictStubAllowed,
  updateAnnictStatus,
} from "./client";

const exchangeParams = {
  code: ANNICT_STUB_CODE,
  clientId: "id",
  clientSecret: "secret",
  redirectUri: "animeishi://annict",
};

afterEach(() => {
  setAnnictStubAllowed(false);
  resetAnnictStubState();
});

describe("isAnnictStubAllowed", () => {
  it("ENVIRONMENT が未設定のローカルだけ許可する", () => {
    expect(isAnnictStubAllowed({})).toBe(true);
    expect(isAnnictStubAllowed({ ENVIRONMENT: "production" })).toBe(false);
    expect(isAnnictStubAllowed({ ENVIRONMENT: "preview" })).toBe(false);
  });
});

describe("Annict スタブ", () => {
  it("許可されていればスタブのコードを固定トークンと交換し、Annict に通信しない", async () => {
    setAnnictStubAllowed(true);
    const fetchImpl = vi.fn<typeof fetch>();

    const token = await exchangeAnnictCode(exchangeParams, fetchImpl);
    const info = await fetchAnnictTokenInfo(token.access_token, fetchImpl);

    expect(token.access_token).toBe(ANNICT_STUB_TOKEN);
    expect(info.resource_owner_id).toBe(ANNICT_STUB_USER_ID);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("スタブのトークンではライブラリの固定データを返す", async () => {
    setAnnictStubAllowed(true);
    const fetchImpl = vi.fn<typeof fetch>();

    const result = await fetchAnnictLibraryEntries(
      ANNICT_STUB_TOKEN,
      fetchImpl,
    );

    expect(JSON.stringify(result)).toContain(ANNICT_STUB_LIBRARY[0].work.title);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("季節を指定していない作品は実行時点の今期の作品として返す", async () => {
    setAnnictStubAllowed(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T00:00:00+09:00"));
    try {
      const result = await fetchAnnictLibraryEntries(
        ANNICT_STUB_TOKEN,
        vi.fn<typeof fetch>(),
      );

      expect(result.entries).toContainEqual(
        expect.objectContaining({
          title: "E2E スタブ作品（視聴中）",
          seasonName: "2027-winter",
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("固定データの無いクエリは空を返さずエラーにする", async () => {
    setAnnictStubAllowed(true);

    await expect(
      annictGraphQL(ANNICT_STUB_TOKEN, "query NoFixture { viewer { id } }"),
    ).rejects.toThrow("Annict stub has no fixture for NoFixture");
  });

  it("許可されていなければスタブのコードでも本物の Annict に送る", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response("{}", { status: 401 }),
    );

    await expect(
      exchangeAnnictCode(exchangeParams, fetchImpl),
    ).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("スタブと関係ないトークンは本物の Annict に送る", async () => {
    setAnnictStubAllowed(true);
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ data: { ok: true } })),
    );

    await annictGraphQL("real-token", "query Q { ok }", {}, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("UpdateStatus で変えた記録をライブラリに反映し、NO_STATE で外す", async () => {
    setAnnictStubAllowed(true);
    const titles = async () =>
      JSON.stringify(await fetchAnnictLibraryEntries(ANNICT_STUB_TOKEN));

    await updateAnnictStatus(
      ANNICT_STUB_TOKEN,
      ANNICT_STUB_UNRECORDED_WORK.id,
      "WANNA_WATCH",
    );
    expect(await titles()).toContain(ANNICT_STUB_UNRECORDED_WORK.title);

    await updateAnnictStatus(
      ANNICT_STUB_TOKEN,
      ANNICT_STUB_UNRECORDED_WORK.id,
      "NO_STATE",
    );
    expect(await titles()).not.toContain(ANNICT_STUB_UNRECORDED_WORK.title);
  });

  it("コードに名前を付けると別アカウントとして記録を分けて持つ", async () => {
    setAnnictStubAllowed(true);
    const partner = await exchangeAnnictCode({
      ...exchangeParams,
      code: `${ANNICT_STUB_CODE}:partner`,
    });
    const titles = async (token: string) =>
      JSON.stringify(await fetchAnnictLibraryEntries(token));

    await updateAnnictStatus(
      partner.access_token,
      ANNICT_STUB_UNRECORDED_WORK.id,
      "WATCHING",
    );

    expect(partner.access_token).toBe(`${ANNICT_STUB_TOKEN}:partner`);
    expect(await titles(partner.access_token)).toContain(
      ANNICT_STUB_UNRECORDED_WORK.title,
    );
    expect(await titles(ANNICT_STUB_TOKEN)).not.toContain(
      ANNICT_STUB_UNRECORDED_WORK.title,
    );
  });

  it("連携し直すと前の利用者が変えた記録を引き継がない", async () => {
    setAnnictStubAllowed(true);
    await updateAnnictStatus(
      ANNICT_STUB_TOKEN,
      ANNICT_STUB_UNRECORDED_WORK.id,
      "WANNA_WATCH",
    );

    await exchangeAnnictCode(exchangeParams);

    expect(
      JSON.stringify(await fetchAnnictLibraryEntries(ANNICT_STUB_TOKEN)),
    ).not.toContain(ANNICT_STUB_UNRECORDED_WORK.title);
  });

  it("固定データに無い作品の更新は成功にしない", async () => {
    setAnnictStubAllowed(true);

    await expect(
      updateAnnictStatus(ANNICT_STUB_TOKEN, btoa("Work-99999"), "WATCHING"),
    ).rejects.toThrow("Annict stub has no work");
  });
});
