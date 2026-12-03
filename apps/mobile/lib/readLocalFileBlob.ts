/**
 * ローカルの file:// / blob: / data: URI を fetch で読み、Blob を返す。
 * 読み取りに失敗したとき（4xx/5xx 相当の status や中身が空）は例外にする。
 */
export async function readLocalFileBlob(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  // file:// の status は環境により 0 になるため、res.ok ではなく 400 以上だけを失敗とみなす。
  if (res.status >= 400) {
    throw new Error(`Local file read failed: ${res.status}`);
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error("Local file read returned an empty body");
  }
  return blob;
}
