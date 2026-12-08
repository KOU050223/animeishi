import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "work-rating:hint-shown:v1";

export async function loadWorkRatingHintSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(STORAGE_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function markWorkRatingHintSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, "1");
  } catch {}
}
