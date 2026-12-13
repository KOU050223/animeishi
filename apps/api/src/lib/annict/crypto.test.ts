import { describe, it, expect } from "vitest";
import { AnnictTokenDecryptError, encryptToken, decryptToken } from "./crypto";

function generateKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes));
}

const TEST_KEY = generateKey();

describe("encryptToken / decryptToken", () => {
  it("暗号化したトークンを復号すると元に戻る", async () => {
    const plain = "annict_access_token_abc123";
    const encrypted = await encryptToken(plain, TEST_KEY);
    const decrypted = await decryptToken(encrypted, TEST_KEY);
    expect(decrypted).toBe(plain);
  });

  it("暗号文には平文が含まれない", async () => {
    const plain = "super_secret_token";
    const encrypted = await encryptToken(plain, TEST_KEY);
    expect(encrypted).not.toContain(plain);
  });

  it("同じ平文でも毎回異なる暗号文になる（IV がランダム）", async () => {
    const plain = "same_token";
    const a = await encryptToken(plain, TEST_KEY);
    const b = await encryptToken(plain, TEST_KEY);
    expect(a).not.toBe(b);
    expect(await decryptToken(a, TEST_KEY)).toBe(plain);
    expect(await decryptToken(b, TEST_KEY)).toBe(plain);
  });

  it("異なる鍵では認証タグの検証に失敗する", async () => {
    const otherKey = generateKey();
    const encrypted = await encryptToken("token", TEST_KEY);
    await expect(decryptToken(encrypted, otherKey)).rejects.toMatchObject({
      name: "AnnictTokenDecryptError",
      reason: "auth_failed",
    });
  });

  it("base64 として読めない暗号文は malformed になる", async () => {
    await expect(
      decryptToken("not-a-valid-ciphertext", TEST_KEY),
    ).rejects.toMatchObject({ reason: "malformed" });
  });

  it("IV 長に満たない暗号文は malformed になる", async () => {
    await expect(decryptToken(btoa("short"), TEST_KEY)).rejects.toMatchObject({
      reason: "malformed",
    });
  });

  it("鍵の形式の誤りは復号失敗と区別して投げる", async () => {
    const encrypted = await encryptToken("token", TEST_KEY);
    const err = await decryptToken(encrypted, btoa("too-short-key")).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(AnnictTokenDecryptError);
  });
});
