import { apiClient } from "@mobile/lib/api";

export function isReviewAccountEmail(
  email: string,
  configured: string | undefined = process.env.EXPO_PUBLIC_REVIEW_ACCOUNT_EMAIL,
): boolean {
  const expected = configured?.trim().toLowerCase();
  if (!expected) return false;
  return email.trim().toLowerCase() === expected;
}

class DemoSignInRejectedError extends Error {
  constructor(readonly status: number) {
    super(`demo sign-in rejected: ${status}`);
    this.name = "DemoSignInRejectedError";
  }
}

export async function requestDemoSignInTicket(
  email: string,
  password: string,
): Promise<string> {
  const res = await apiClient.auth["demo-sign-in"].$post({
    json: { email, password },
  });
  if (!res.ok) throw new DemoSignInRejectedError(res.status);
  const { ticket } = await res.json();
  return ticket;
}
