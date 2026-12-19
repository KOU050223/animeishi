import { clerkSetup } from "@clerk/testing/playwright";
import { clerkPublishableKey, clerkSecretKey } from "./env";

// Clerk のボット対策（サインアップ時の Turnstile）を Testing Token で通す。
// clerkSetup は環境変数からキーを読むので、.dev.vars / .env の値を渡しておく。
export default async function globalSetup(): Promise<void> {
  process.env.CLERK_SECRET_KEY = clerkSecretKey();
  process.env.CLERK_PUBLISHABLE_KEY = clerkPublishableKey();
  await clerkSetup();
}
