import { describe, expect, it } from "vitest";
import { userKeyDigestInput, userKeyFromDigest } from "./userKey";

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("user_key", () => {
  // ソルトや桁数が変わると、同じユーザーが別の user_key になり、過去のイベントと突き合わせられなくなる。
  it("同じユーザー ID からは以前と同じ user_key を作る", async () => {
    const digest = await sha256Hex(userKeyDigestInput("user_2abcDEF"));
    expect(userKeyFromDigest(digest)).toBe("c0c576f88b8d9d85");
  });
});
