import type { RefObject } from "react";
import type { ViewInstance } from "react-native";

export type SaveQrImage = (
  target: RefObject<ViewInstance | null>,
  options: { title: string; backgroundColor: string },
) => Promise<void>;
