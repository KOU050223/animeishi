import type { TranslationKey } from "@mobile/lib/i18n/keys";
import type { MeishiDocument } from "./types";

export const MEISHI_REQUIRED_FAVORITES = 3;

export type MeishiCompletionStep =
  | "avatar"
  | "displayName"
  | "favorites"
  | "template";

export const MEISHI_COMPLETION_STEPS: readonly MeishiCompletionStep[] = [
  "avatar",
  "displayName",
  "favorites",
  "template",
];

export const MEISHI_COMPLETION_STEP_LABELS: Record<
  MeishiCompletionStep,
  TranslationKey
> = {
  avatar: "アイコン",
  displayName: "表示名",
  favorites: "推し作品 3 件",
  template: "テンプレート",
};

export type MeishiCompletionInput = {
  profileImageUrl?: string | null | undefined;
  username?: string | null | undefined;
  favoritesCount: number;
  document: MeishiDocument | null | undefined;
};

export function missingMeishiCompletionSteps(
  input: MeishiCompletionInput,
): MeishiCompletionStep[] {
  const missing: MeishiCompletionStep[] = [];
  if (!input.profileImageUrl?.trim()) missing.push("avatar");
  if (!input.username?.trim()) missing.push("displayName");
  if (input.favoritesCount < MEISHI_REQUIRED_FAVORITES) {
    missing.push("favorites");
  }
  if (!input.document) missing.push("template");
  return missing;
}

export function isMeishiComplete(input: MeishiCompletionInput): boolean {
  return missingMeishiCompletionSteps(input).length === 0;
}
