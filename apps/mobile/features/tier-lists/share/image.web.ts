import { API_HOSTED_IMAGE_PATH_PREFIXES } from "@animeishi/shared";
import { toPng } from "html-to-image";
import { apiUrl } from "@mobile/lib/apiUrl";
import type { CaptureTierListImageFile, ShareTierListImage } from "./types";

const IMAGE_LOAD_TIMEOUT_MS = 5000;

/**
 * 作品画像を API の画像プロキシ経由で取得し直す URL。
 * 外部 CDN（Annict / AniList / MAL 等）は CORS ヘッダを返さないため、
 * html-to-image が画像をインライン化できず空欄になる。
 */
function buildImageProxyUrl(imageUrl: string): string {
  return `${apiUrl.replace(/\/+$/, "")}/share/image-proxy?url=${encodeURIComponent(imageUrl)}`;
}

function isApiHostedImageUrl(src: string): boolean {
  try {
    const url = new URL(src);
    return (
      url.origin === new URL(apiUrl).origin &&
      API_HOSTED_IMAGE_PATH_PREFIXES.some((path) =>
        url.pathname.startsWith(path),
      )
    );
  } catch {
    return false;
  }
}

function waitForImage(img: HTMLImageElement): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", onError);
      resolve(ok);
    };
    const onLoad = () => finish(true);
    const onError = () => finish(false);
    const timer = setTimeout(() => finish(false), IMAGE_LOAD_TIMEOUT_MS);
    img.addEventListener("load", onLoad);
    img.addEventListener("error", onError);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, body] = dataUrl.split(",");
  const mime = /^data:(.*?)(?:;|$)/.exec(header ?? "")?.[1] || "image/png";
  const binary = atob(body ?? "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function toFileName(title: string): string {
  const base = title.replace(/[\\/:*?"<>|]/g, "_").trim();
  return `${base || "tier-list"}.png`;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  // click は同期的にダウンロードを開始する。即 revoke でも問題ないブラウザが
  // 多いが、実装差を吸収するため次タスクで解放する。
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export const captureTierListImageFile: CaptureTierListImageFile = async (
  target,
  { title, backgroundColor, pixelRatio = 2, fontEmbedCSS },
) => {
  const node = target.current as unknown;
  if (!(node instanceof HTMLElement)) {
    throw new Error("キャプチャ対象の DOM 要素が見つかりません");
  }

  const images = Array.from(node.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute("src") ?? "";
      if (!/^https?:\/\//i.test(src)) return;
      if (isApiHostedImageUrl(src)) return;
      img.src = buildImageProxyUrl(src);
      if (!(await waitForImage(img))) img.remove();
    }),
  );

  const dataUrl = await toPng(node, {
    pixelRatio,
    backgroundColor,
    ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true }),
  });

  return new File([dataUrlToBlob(dataUrl)], toFileName(title), {
    type: "image/png",
  });
};

export function canShareImageFile(file: File): boolean {
  // share・canShare・clipboard は非対応ブラウザや非セキュアコンテキストで存在しない。
  const nav: Partial<Navigator> = navigator;
  return (
    typeof nav.canShare === "function" &&
    typeof nav.share === "function" &&
    nav.canShare({ files: [file] })
  );
}

/**
 * 共有シートで画像ファイルを渡す。ユーザーがシートを閉じた（AbortError）は
 * 完了扱いでそのまま返る。それ以外の失敗は throw する。
 * ユーザー操作期限があるためクリックハンドラ内で直接呼ぶこと
 * （生成処理の後に呼ぶと期限切れで NotAllowedError になる）。
 */
export async function shareImageFile(file: File, title: string): Promise<void> {
  const nav: Partial<Navigator> = navigator;
  if (typeof nav.share !== "function") {
    throw new Error("Web Share API を利用できません");
  }
  try {
    await nav.share({ files: [file], title });
  } catch (e) {
    if ((e as DOMException).name === "AbortError") return;
    throw e;
  }
}

export function downloadImageFile(file: File): void {
  downloadBlob(file, file.name);
}

export const shareTierListImage: ShareTierListImage = async (
  target,
  { dialogTitle, backgroundColor, fontEmbedCSS },
) => {
  const file = await captureTierListImageFile(target, {
    title: dialogTitle,
    backgroundColor,
    fontEmbedCSS,
  });
  if (canShareImageFile(file)) {
    try {
      await shareImageFile(file, dialogTitle);
      return;
    } catch {}
  }
  downloadImageFile(file);
};
