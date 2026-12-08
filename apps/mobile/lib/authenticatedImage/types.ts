import type { ImageSource } from "expo-image";

export type UseAuthenticatedImageSource = (
  uri: string | null | undefined,
) => ImageSource | null;
