// 機能フラグの集約点。
// プラットフォームで既定値が異なるフラグは拡張子分割したモジュールから集める
// （danimeImport.ts / .web.ts / .native.ts。呼び出し側は拡張子なしで import する）。
import { danimeImport } from "./danimeImport";
import { googleSignIn } from "./googleSignIn";
import { passkey } from "./passkey";
import { smartAppBanner } from "./smartAppBanner";

export const featureFlags = {
  // デバッグ用途パネル。Release ビルドに出ないよう __DEV__ を必須条件にする。
  debugPanel: __DEV__ && process.env.EXPO_PUBLIC_FEATURE_DEBUG_PANEL === "true",
  // dアニメ取り込み（#751 でネイティブでも有効化）。App Store 審査 5.2.2 で
  // 指摘された場合は EXPO_PUBLIC_FEATURE_DANIME_IMPORT_NATIVE=false で
  // ビルドし直して再提出する。
  danimeImport,
  // キャラクター・自由作成 tier 表（#724）。v1.0 ではシーズン版のみ公開
  // するため既定非表示。有効化は
  // EXPO_PUBLIC_FEATURE_CHARACTER_TIER_LIST / _CUSTOM_TIER_LIST=true。
  characterTierList:
    process.env.EXPO_PUBLIC_FEATURE_CHARACTER_TIER_LIST === "true",
  customTierList: process.env.EXPO_PUBLIC_FEATURE_CUSTOM_TIER_LIST === "true",
  // Google ログイン（#89）。開発インスタンス（pk_test_）のみ既定 ON。
  googleSignIn,
  // パスキー（#181）。Web のみ。ネイティブは #107 待ちのため常に無効。
  passkey,
  // Smart App Banner（#220）。App Store 公開後に環境変数で有効化する。
  smartAppBanner,
} as const;
