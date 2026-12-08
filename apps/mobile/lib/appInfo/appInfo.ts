import type { GetAppInfo } from "./types";

export const getAppInfo: GetAppInfo = () => {
  throw new Error(
    "appInfo.getAppInfo: プラットフォーム実装が解決されていません",
  );
};
