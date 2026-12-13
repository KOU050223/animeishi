import { ImageManipulator, type ImageResult } from "expo-image-manipulator";
import { MEISHI_ASSET_MAX_BYTES } from "@animeishi/shared";
import {
  resolveImageOutputFormat,
  type ImageOutputFormat,
} from "@mobile/lib/imageOutputFormat";
import { readLocalFileBlob } from "./readLocalFileBlob";

export const AVATAR_MAX_DIMENSION = 512;

export const MEISHI_IMAGE_MAX_DIMENSION = 1024;

export type ImageSize = { width: number; height: number };

export type CompressedImage = ImageResult & {
  mimeType: ImageOutputFormat["mimeType"];
};

export function calcResizedSize(
  { width, height }: ImageSize,
  maxDimension: number = AVATAR_MAX_DIMENSION,
): ImageSize {
  const longestSide = Math.max(width, height);
  if (longestSide <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / longestSide;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

export async function compressAvatarImage(
  uri: string,
  source: ImageSize,
): Promise<CompressedImage> {
  const size = calcResizedSize(source);
  const { format, mimeType } = resolveImageOutputFormat();
  const image = await ImageManipulator.manipulate(uri)
    .resize(size)
    .renderAsync();
  const saved = await image.saveAsync({ format });
  return { ...saved, mimeType };
}

export const MEISHI_IMAGE_MAX_BYTES = MEISHI_ASSET_MAX_BYTES;

const MEISHI_IMAGE_ATTEMPTS: readonly {
  maxDimension: number;
  compress: number;
}[] = [
  { maxDimension: MEISHI_IMAGE_MAX_DIMENSION, compress: 0.8 },
  { maxDimension: MEISHI_IMAGE_MAX_DIMENSION, compress: 0.6 },
  { maxDimension: 768, compress: 0.6 },
  { maxDimension: 512, compress: 0.6 },
];

async function readByteLength(uri: string): Promise<number> {
  const blob = await readLocalFileBlob(uri);
  return blob.size;
}

export async function compressMeishiImage(
  uri: string,
  source: ImageSize,
): Promise<CompressedImage> {
  const { format, mimeType } = resolveImageOutputFormat();
  let saved: ImageResult | null = null;
  for (const attempt of MEISHI_IMAGE_ATTEMPTS) {
    const size = calcResizedSize(source, attempt.maxDimension);
    const image = await ImageManipulator.manipulate(uri)
      .resize(size)
      .renderAsync();
    saved = await image.saveAsync({ format, compress: attempt.compress });
    if ((await readByteLength(saved.uri)) <= MEISHI_IMAGE_MAX_BYTES) break;
  }
  return { ...(saved as ImageResult), mimeType };
}
