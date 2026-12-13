const IV_LENGTH = 12;

/**
 * 保存済みトークンが復号できない。鍵の形式の誤り（importKey が投げる）とは区別し、
 * 呼び出し側はこのエラーだけを「未連携」として扱う。
 * - malformed: base64 として読めない、または IV 長に満たない
 * - auth_failed: 認証タグの検証に失敗した（鍵の差し替え・暗号文の改ざん）
 */
export class AnnictTokenDecryptError extends Error {
  constructor(
    readonly reason: "malformed" | "auth_failed",
    options?: { cause?: unknown },
  ) {
    super(`annict token decrypt failed: ${reason}`, options);
    this.name = "AnnictTokenDecryptError";
  }
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function importKey(keyBase64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(keyBase64);
  if (raw.length !== 32) {
    throw new Error(
      "ANNICT_ENCRYPTION_KEY は base64 エンコードした 32byte でなければなりません",
    );
  }
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export async function assertEncryptionKey(keyBase64: string): Promise<void> {
  await importKey(keyBase64);
}

export async function encryptToken(
  plain: string,
  keyBase64: string,
): Promise<string> {
  const key = await importKey(keyBase64);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(IV_LENGTH)));
  const encoded = new Uint8Array(new TextEncoder().encode(plain));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded,
  );
  const cipher = new Uint8Array(cipherBuf);
  const combined = new Uint8Array(iv.length + cipher.length);
  combined.set(iv, 0);
  combined.set(cipher, iv.length);
  return bytesToBase64(combined);
}

export async function decryptToken(
  encrypted: string,
  keyBase64: string,
): Promise<string> {
  const key = await importKey(keyBase64);
  let combined: Uint8Array<ArrayBuffer>;
  try {
    combined = base64ToBytes(encrypted);
  } catch (cause) {
    throw new AnnictTokenDecryptError("malformed", { cause });
  }
  if (combined.length <= IV_LENGTH) {
    throw new AnnictTokenDecryptError("malformed");
  }
  const iv = combined.slice(0, IV_LENGTH);
  const cipher = combined.slice(IV_LENGTH);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      cipher,
    );
  } catch (cause) {
    throw new AnnictTokenDecryptError("auth_failed", { cause });
  }
  return new TextDecoder().decode(plainBuf);
}
