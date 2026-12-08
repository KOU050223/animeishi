// Smart App Banner（issue #220）。アプリが App Store で公開されるまでは
// バナーを出すと開けないストアページへ誘導するため、既定は無効。
// 公開後は EXPO_PUBLIC_FEATURE_SMART_APP_BANNER=true を設定して Web を
// ビルドし直して有効化する。
export const smartAppBanner =
  process.env.EXPO_PUBLIC_FEATURE_SMART_APP_BANNER === "true";
