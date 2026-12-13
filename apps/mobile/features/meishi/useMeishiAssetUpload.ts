import { useMutation } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { apiClient, apiFetch } from "@mobile/lib/api";
import {
  ApiRequestError,
  readApiErrorCode,
  readRetryAfterSeconds,
} from "@mobile/lib/apiError";
import { apiErrorMessage } from "@mobile/lib/apiErrorMessages";
import { compressMeishiImage } from "@mobile/lib/imageCompression";
import { readLocalFileBlob } from "@mobile/lib/readLocalFileBlob";

const MEISHI_ASSET_UPLOAD_URL = apiClient.me["meishi-assets"].$url().toString();

export async function pickMeishiImage(): Promise<ImagePicker.ImagePickerAsset | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("写真へのアクセスが許可されていません");
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
  });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }
  return result.assets[0] ?? null;
}

export function useMeishiAssetUpload() {
  // react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation
  return useMutation({
    mutationFn: async (asset: ImagePicker.ImagePickerAsset) => {
      const compressed = await compressMeishiImage(asset.uri, {
        width: asset.width,
        height: asset.height,
      });

      const blob = await readLocalFileBlob(compressed.uri).catch(() => {
        throw new Error("画像の読み込みに失敗しました");
      });

      const res = await apiFetch({
        onHttpError: async (errorRes) => {
          const code = await readApiErrorCode(errorRes);
          return new ApiRequestError(
            errorRes.status,
            apiErrorMessage(code) ?? "画像のアップロードに失敗しました",
            code,
            readRetryAfterSeconds(errorRes),
          );
        },
      })(MEISHI_ASSET_UPLOAD_URL, {
        method: "POST",
        headers: { "Content-Type": compressed.mimeType },
        body: blob,
      });
      return (await res.json()) as { url: string };
    },
  });
}
