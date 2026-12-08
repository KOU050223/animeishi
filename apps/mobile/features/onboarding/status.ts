import AsyncStorage from "@react-native-async-storage/async-storage";

const storageKey = (userId: string) => `onboarding:status:v1:${userId}`;

export type OnboardingStatus = "completed" | "skipped";

export type OnboardingRecord = {
  status: OnboardingStatus;
  finishedAt: number;
};

export async function loadOnboardingStatus(
  userId: string,
): Promise<OnboardingRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const rec = parsed as Partial<OnboardingRecord>;
    if (rec.status !== "completed" && rec.status !== "skipped") return null;
    return {
      status: rec.status,
      finishedAt: typeof rec.finishedAt === "number" ? rec.finishedAt : 0,
    };
  } catch {
    return null;
  }
}

export async function saveOnboardingStatus(
  userId: string,
  status: OnboardingStatus,
): Promise<void> {
  try {
    const record: OnboardingRecord = { status, finishedAt: Date.now() };
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(record));
  } catch {}
}
