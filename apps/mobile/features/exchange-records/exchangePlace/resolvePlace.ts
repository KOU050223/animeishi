import type { ResolvePlaceName } from "./types";

export const resolvePlaceName: ResolvePlaceName = () => {
  throw new Error(
    "resolvePlaceName がこのプラットフォームで解決されませんでした",
  );
};
