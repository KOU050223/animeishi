const expoPreset = require("jest-expo/jest-preset");

/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // vp run はタスクが読んだファイルとディレクトリ一覧を入力として追跡し、test をキャッシュする
  // （issue #251）。テストファイルの一覧（Haste マップのクロール）を追跡できるように、
  // watchman（デーモン経由で一覧を得る）と `find` の子プロセス（macOS の /usr/bin/find は
  // SIP で保護されていて追跡できない）を使わせず、Node の fs API でクロールさせる。
  // そうしないとテストファイルを追加・削除してもキャッシュヒットしてしまう。
  // haste は preset とマージされず置き換わるため、jest-expo の設定を展開して引き継ぐ。
  watchman: false,
  haste: { ...expoPreset.haste, forceNodeFilesystemAPI: true },
  testPathIgnorePatterns: ["/node_modules/", "\\.unit\\.test\\.[jt]sx?$"],
  maxWorkers: "50%",
  testTimeout: 30_000,
  workerIdleMemoryLimit: "512MB",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  transformIgnorePatterns: [
    "node_modules/\\.pnpm/(?!.*node_modules/((jest-)?react-native|react-native-css|@react-native(-community)?|@react-native/js-polyfills|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|nativewind|@clerk/expo|hono|@tanstack|zustand))",
  ],
  // pnpm レイアウトでは依存パッケージの node_modules シンボリックリンク経由で
  // 同一パッケージが別パスとして解決され、react-native/jest/setup.js が登録する
  // NativeModules 等のモックとパスが一致せず実装側が読み込まれる
  // （__fbBatchedBridgeConfig invariant）。resolver で実パスに正規化して
  // モジュールを単一インスタンスにする。
  resolver: require.resolve("./jest.resolver.cjs"),
  moduleNameMapper: {
    "^@mobile/(.*)$": "<rootDir>/$1",
    "^@animeishi/danime-core$":
      "<rootDir>/../../packages/danime-core/src/index.ts",
    "^@animeishi/observability$":
      "<rootDir>/../../packages/observability/src/index.ts",
    "^@animeishi/shared$": "<rootDir>/../../packages/shared/src/index.ts",
    "^@sentry/react-native$": "<rootDir>/__mocks__/@sentry/react-native.ts",
    "^@expo/ui$": "<rootDir>/__mocks__/@expo/ui.tsx",
    "^(\\.{1,2}/.*)\\.js$": "$1",
    "^@clerk/expo$": "<rootDir>/__mocks__/@clerk/expo.ts",
    "^@clerk/expo/legacy$": "<rootDir>/__mocks__/@clerk/expo.ts",
  },
};
