import { annictTokenStorage } from "./storage";

export async function buildAnnictAuthHeader(): Promise<Record<string, string>> {
  const token = await annictTokenStorage.get();
  return token ? { "X-Annict-Token": token } : {};
}
