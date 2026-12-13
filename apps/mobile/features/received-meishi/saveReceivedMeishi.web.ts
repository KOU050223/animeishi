import { downloadImageFile } from "@mobile/features/tier-lists/share/image";
import type { SaveReceivedMeishi } from "./types";

export const saveReceivedMeishi: SaveReceivedMeishi = async ({
  imageUrl,
  title,
}) => {
  const res = await fetch(imageUrl);
  if (!res.ok) {
    throw new Error(`名刺画像の取得に失敗しました（${res.status}）`);
  }
  const blob = await res.blob();
  downloadImageFile(
    new File([blob], toFileName(title), { type: blob.type || "image/png" }),
  );
};

function toFileName(title: string): string {
  const base = title.replace(/[\\/:*?"<>|]/g, "_").trim();
  return `${base || "meishi"}.png`;
}
