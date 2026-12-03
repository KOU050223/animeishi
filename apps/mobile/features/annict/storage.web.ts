import type { AnnictTokenStorage } from "./types";

// Web の Annict トークンはサーバーが D1 に暗号化して保持し、クライアントは持たない
// （buildAnnictAuthHeader.web.ts 参照）。localStorage に置くと XSS で長期トークンを
// 回収されるため、ここでは保存しない。remove だけは、以前の版が localStorage に
// 残したトークンをアカウント削除時に消すために残している。
const LEGACY_ANNICT_TOKEN_KEY = "annict_token";

export const annictTokenStorage: AnnictTokenStorage = {
  get: async () => null,
  set: async () => {},
  remove: async () => {
    try {
      globalThis.localStorage?.removeItem(LEGACY_ANNICT_TOKEN_KEY);
    } catch {
      // storage 無効化環境（プライベートブラウズ等）。削除に失敗しても致命ではない。
    }
  },
};
