import type { UseAuthenticatedImageSource } from "./types";

export const useAuthenticatedImageSource: UseAuthenticatedImageSource = () => {
  throw new Error(
    "useAuthenticatedImageSource: プラットフォーム実装が解決されていません",
  );
};
