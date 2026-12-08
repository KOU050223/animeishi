import type { AlertDialog, ConfirmDialog } from "./types";

export const alert: AlertDialog = () => {
  throw new Error("dialog.alert: プラットフォーム実装が解決されていません");
};

export const confirm: ConfirmDialog = () => {
  throw new Error("dialog.confirm: プラットフォーム実装が解決されていません");
};
