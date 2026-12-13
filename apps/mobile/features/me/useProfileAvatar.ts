import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@clerk/expo";
import * as ImagePicker from "expo-image-picker";
import { apiClient, apiFetch } from "@mobile/lib/api";
import { compressAvatarImage } from "@mobile/lib/imageCompression";
import { PROFILE_QUERY_KEY } from "@mobile/features/me/useProfile";
import { readLocalFileBlob } from "@mobile/lib/readLocalFileBlob";

const AVATAR_UPLOAD_URL = apiClient.me.profile.avatar.$url().toString();

async function pickAvatarImage(): Promise<ImagePicker.ImagePickerAsset | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("写真へのアクセスが許可されていません");
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }
  return result.assets[0] ?? null;
}

export function useProfileAvatarUpload() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (asset?: ImagePicker.ImagePickerAsset) => {
      const picked = asset ?? (await pickAvatarImage());
      if (!picked) return null;

      const compressed = await compressAvatarImage(picked.uri, {
        width: picked.width,
        height: picked.height,
      });

      const blob = await readLocalFileBlob(compressed.uri);

      const res = await apiFetch({
        errorMessage: "画像のアップロードに失敗しました",
      })(AVATAR_UPLOAD_URL, {
        method: "PUT",
        headers: { "Content-Type": compressed.mimeType },
        body: blob,
      });
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: userId ? [...PROFILE_QUERY_KEY, userId] : PROFILE_QUERY_KEY,
      });
    },
  });
}
