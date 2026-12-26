import { clerkSecretKey } from "./env";

const CLERK_API = "https://api.clerk.com/v1";

async function clerk<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${CLERK_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${clerkSecretKey()}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`Clerk ${path} failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()) as T;
}

/**
 * Clerk のテストモードで検証コード 424242 が通るメールアドレス
 * （https://clerk.com/docs/testing/test-emails-and-phones）。
 */
export function testEmail(label: string): string {
  return `e2e-${label}-${Date.now()}+clerk_test@example.com`;
}

export const TEST_PASSWORD = "Animeishi-e2e-Passw0rd!";
export const TEST_VERIFICATION_CODE = "424242";

export async function createClerkUser(label: string): Promise<string> {
  const user = await clerk<{ id: string }>("/users", {
    method: "POST",
    body: JSON.stringify({
      email_address: [testEmail(label)],
      password: TEST_PASSWORD,
      skip_password_checks: true,
    }),
  });
  return user.id;
}

/** UI を通さずに API を叩くためのセッショントークン（有効期限は短いので使う直前に取る） */
export async function sessionTokenFor(userId: string): Promise<string> {
  const session = await clerk<{ id: string }>("/sessions", {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
  });
  const { jwt } = await clerk<{ jwt: string }>(`/sessions/${session.id}/tokens`, {
    method: "POST",
  });
  return jwt;
}

export async function deleteClerkUser(userId: string): Promise<void> {
  await clerk(`/users/${userId}`, { method: "DELETE" });
}

export async function findClerkUserIdByEmail(email: string): Promise<string | undefined> {
  const users = await clerk<{ id: string }[]>(`/users?email_address=${encodeURIComponent(email)}`);
  return users[0]?.id;
}
