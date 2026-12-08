import * as SecureStore from "expo-secure-store";
import type { AnnictTokenStorage } from "./types";

const ANNICT_TOKEN_KEY = "annict_token";

export const annictTokenStorage: AnnictTokenStorage = {
  get: () => SecureStore.getItemAsync(ANNICT_TOKEN_KEY),
  set: (token) => SecureStore.setItemAsync(ANNICT_TOKEN_KEY, token),
  remove: () => SecureStore.deleteItemAsync(ANNICT_TOKEN_KEY),
};
