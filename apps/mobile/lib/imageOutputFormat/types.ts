import type { SaveFormat } from "expo-image-manipulator";

export type ImageOutputFormat = {
  format: SaveFormat;
  mimeType: "image/webp" | "image/jpeg";
};
