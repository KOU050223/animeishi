import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:8787";
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 8790);
export const WEB_URL = `http://localhost:${WEB_PORT}`;

function readEnvFile(relativePath: string, name: string): string | undefined {
  const path = fileURLToPath(new URL(relativePath, import.meta.url));
  try {
    const line = readFileSync(path, "utf8")
      .split("\n")
      .find((l) => l.startsWith(`${name}=`));
    return line
      ?.slice(name.length + 1)
      .trim()
      .replace(/^"(.*)"$/, "$1");
  } catch {
    return undefined;
  }
}

/** CI は環境変数、ローカルは API と同じ apps/api/.dev.vars から読む */
export function clerkSecretKey(): string {
  const key =
    process.env.CLERK_SECRET_KEY ?? readEnvFile("../../api/.dev.vars", "CLERK_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error("CLERK_SECRET_KEY に Clerk 開発インスタンスの sk_test_ を設定してください");
  }
  return key;
}

/** CI は環境変数、ローカルはアプリと同じ apps/mobile/.env から読む */
export function clerkPublishableKey(): string {
  const key =
    process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ??
    readEnvFile("../../mobile/.env", "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY");
  if (!key?.startsWith("pk_test_")) {
    throw new Error(
      "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY に Clerk 開発インスタンスの pk_test_ を設定してください",
    );
  }
  return key;
}
