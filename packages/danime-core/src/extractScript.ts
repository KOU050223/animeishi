import { DANIME_EXTRACT_RUNNER_JS } from "./extractRunner.generated";
import { DANIME_EXTRACT_SCHEMA_VERSION } from "./types";

export const DANIME_HISTORY_URL =
  "https://animestore.docomo.ne.jp/animestore/mpa_hst_pc?workType=0";

export const DANIME_EXTRACT_OK = "animeishi:danime-extract";
export const DANIME_EXTRACT_ERR = "animeishi:danime-extract-error";

export const DANIME_POSTBACK_DATA = "animeishi:danime-data";
export const DANIME_POSTBACK_ACK = "animeishi:danime-ack";

export const DANIME_ORIGIN = "https://animestore.docomo.ne.jp";

/**
 * @param appOrigin ブックマークレット経路で結果を postMessage する Animeishi 側
 *   オリジン（例: location.origin）。ネイティブ注入用は空文字（転送を無効化）。
 */
export function danimeExtractScript(appOrigin: string): string {
  const config = {
    msgOk: DANIME_EXTRACT_OK,
    msgErr: DANIME_EXTRACT_ERR,
    msgData: DANIME_POSTBACK_DATA,
    msgAck: DANIME_POSTBACK_ACK,
    schemaVersion: DANIME_EXTRACT_SCHEMA_VERSION,
    appOrigin,
  };
  return `(${DANIME_EXTRACT_RUNNER_JS})(${JSON.stringify(config)});`;
}

export const DANIME_NATIVE_EXTRACT_SCRIPT = danimeExtractScript("");

/**
 * Web 版でユーザーにブックマーク登録させるための javascript: URL。
 *
 * @param appOrigin 抽出結果の転送先となる Animeishi Web のオリジン
 *   （呼び出し側で location.origin を渡す。デプロイ先で変わるため埋め込み必須）。
 */
export function buildDanimeBookmarklet(appOrigin: string): string {
  return `javascript:${encodeURIComponent(danimeExtractScript(appOrigin))}`;
}
