import type { MenuPickerProps } from "./types";

export function MenuPicker<T extends string | number>(
  _props: MenuPickerProps<T>,
): never {
  throw new Error("MenuPicker: プラットフォーム実装が解決されていません");
}
