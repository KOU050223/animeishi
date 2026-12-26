import { API_URL } from "./env";
import { createClerkUser, sessionTokenFor } from "./clerk";

async function api(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`API ${path} failed (${res.status}): ${await res.text()}`);
  }
  return res;
}

export type SeededUser = {
  clerkUserId: string;
  username: string;
  handle: string;
};

/**
 * 名刺を渡す側のユーザーを UI を通さずに用意する。
 * API の認証ミドルウェアが初回リクエストでユーザー行を作るので、プロフィールを入れるだけでよい。
 */
export async function seedProfileUser(label: string): Promise<SeededUser> {
  const clerkUserId = await createClerkUser(label);
  const suffix = Date.now().toString(36);
  const username = `E2E ${label} ${suffix}`;
  const handle = `e2e_${label}_${suffix}`.slice(0, 20);
  const token = await sessionTokenFor(clerkUserId);
  await api(token, "/me/profile", {
    method: "PUT",
    body: JSON.stringify({ username, handle, isPublic: true }),
  });
  return { clerkUserId, username, handle };
}
