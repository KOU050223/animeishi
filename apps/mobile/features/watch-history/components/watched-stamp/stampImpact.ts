import type { StampImpact } from "./types";

export const stampImpact: StampImpact = () => {
  throw new Error(
    "stampImpact: プラットフォーム実装が解決されていません（.native / .web）",
  );
};
