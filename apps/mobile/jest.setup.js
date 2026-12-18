// react-test-renderer 環境では TouchableOpacity のネイティブ駆動アニメーション
// （useNativeDriver: true）がアタッチ済みのビューを見つけられず
// "Unable to locate attached view in the native tree" で失敗する。
// テスト中はネイティブ駆動を無効化して JS 駆動にフォールバックさせる。
// React Native 0.81 では NativeAnimatedHelper のパスが
// Libraries/Animated/NativeAnimatedHelper.js から src/private/animated/ へ移動している。
jest.mock("react-native/src/private/animated/NativeAnimatedHelper");

process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ??= "pk_test_jest";

// TouchableOpacity は押下時の opacity 変更に Animated.timing を使う。
// Jest ではその非同期更新がテストの act 境界外に残りやすいため、
// テスト環境では同じ pressable な振る舞いを保ったままアニメーションを外す。
jest.mock("react-native", () => {
  const React = require("react");
  const ReactNative = jest.requireActual("react-native");

  const TouchableOpacity = React.forwardRef(
    ({ activeOpacity: _activeOpacity, ...props }, ref) => (
      <ReactNative.Pressable ref={ref} {...props} />
    ),
  );
  TouchableOpacity.displayName = "TouchableOpacity";

  Object.defineProperty(ReactNative, "TouchableOpacity", {
    configurable: true,
    enumerable: true,
    value: TouchableOpacity,
  });

  return ReactNative;
});

jest.mock("react-native-worklets", () =>
  require("react-native-worklets/src/mock"),
);
jest.mock("react-native-reanimated", () =>
  require("react-native-reanimated/mock"),
);

// @expo/vector-icons は初回レンダリング時にフォント読み込み状態を setState する。
// アイコンそのものを検証しないテストでは非同期更新だけがノイズになるため、
// 軽量な no-op コンポーネントに差し替える。
jest.mock("@expo/vector-icons/Ionicons", () => {
  const Icon = () => null;
  Icon.glyphMap = {};

  return {
    __esModule: true,
    default: Icon,
  };
});

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock(
  "react-native-safe-area-context",
  () => require("react-native-safe-area-context/jest/mock").default,
);

jest.mock("expo-localization", () => ({
  getLocales: () => [{ languageCode: "ja" }],
}));

// 通知の許可は既定で「まだ聞いていない」。テストごとに上書きできる。
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({
    granted: false,
    canAskAgain: true,
  })),
  requestPermissionsAsync: jest.fn(async () => ({
    granted: false,
    canAskAgain: false,
  })),
  getExpoPushTokenAsync: jest.fn(async () => ({
    data: "ExponentPushToken[test]",
  })),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
}));

jest.mock("expo-auth-session", () => ({
  makeRedirectUri: jest.fn(({ path } = {}) => `animeishi://${path ?? ""}`),
}));

jest.mock("expo-font", () => ({
  isLoaded: jest.fn(() => false),
  isLoading: jest.fn(() => false),
  getLoadedFonts: jest.fn(() => []),
  loadAsync: jest.fn(async () => {}),
  unloadAsync: jest.fn(async () => {}),
  unloadAllAsync: jest.fn(async () => {}),
}));

jest.mock("expo-file-system", () => {
  class MockDirectory {
    constructor(...uris) {
      this.uri = uris.map((u) => (typeof u === "string" ? u : u.uri)).join("/");
      this.exists = false;
    }
    create() {
      this.exists = true;
    }
  }
  class MockFile {
    constructor(...uris) {
      this.uri = uris.map((u) => (typeof u === "string" ? u : u.uri)).join("/");
      this.exists = false;
      this.size = 0;
    }
    delete() {
      this.exists = false;
      this.size = 0;
    }
    async move(dest) {
      this.uri = dest.uri;
    }
    static async downloadFileAsync(_url, dest) {
      dest.exists = true;
      dest.size = 1;
      return dest;
    }
  }
  return {
    Directory: MockDirectory,
    File: MockFile,
    Paths: {
      cache: new MockDirectory("file:///mock-cache"),
      document: new MockDirectory("file:///mock-document"),
    },
  };
});

Object.defineProperty(navigator, "languages", {
  get: () => ["ja"],
  configurable: true,
});

jest.mock("@mobile/lib/analytics/client", () => ({
  isAnalyticsEnabled: jest.fn(() => false),
  captureAnalyticsEvent: jest.fn(async () => {}),
  identifyAnalyticsUser: jest.fn(async () => {}),
  resetAnalyticsUser: jest.fn(async () => {}),
  flushAnalytics: jest.fn(async () => {}),
  subscribeFeatureFlag: jest.fn(() => () => {}),
  resetAnalyticsClientForTest: jest.fn(),
}));

// RNTL の act は常に async になるため、タイマーコールバックから await 無しで
// 呼ぶと逆に act 未 await の警告が出る。ここでは React 本体の同期 act を使う。
const { act } = require("react");
const { notifyManager } = require("@tanstack/react-query");

function actSync(callback) {
  const previousActEnvironment = global.IS_REACT_ACT_ENVIRONMENT;
  // RNTL の waitFor はポーリング中だけ IS_REACT_ACT_ENVIRONMENT を false にする。
  // React Query の通知はその間にもタイマーで届くため、act に包む間だけ true に戻す。
  global.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    act(() => {
      callback();
    });
  } finally {
    global.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
  }
}

// React Query は状態通知を setTimeout(0) で束ねる。テストではその通知が
// render や fireEvent の act 境界の外で走りやすいため、通知自体を act に包む。
notifyManager.setNotifyFunction((callback) => {
  actSync(callback);
});
// batch 中は外側の act だけが flush し、個別通知の act はネスト扱いで
// flush しない。これで本番のバッチ通知に近い描画単位を保つ。
notifyManager.setBatchNotifyFunction((callback) => {
  actSync(callback);
});

require("@mobile/lib/i18n");

// react-test-renderer は初回 render 時に Reconciler と RN のビュー設定を
// 遅延初期化するため、テストファイル内の最初の render だけが数秒かかる
// （issue #41: CI の遅いランナーでは 5 秒のデフォルトタイムアウトを超えた。
// ローカル実測でウォームアップ前の初回 render は約 3.5〜4 秒）。
// setup ファイルはテストのタイムアウト計測に含まれないため、ここで一度
// 描画して初期化コストを各テストの計測時間から外す。
// Jest 30 では setupFilesAfterEnv の CJS モジュールが async 関数を export すると
// Jest がその完了を待つ（jestjs/jest#10962）。ウォームアップの描画が最初の
// テストと重ならないよう、export した関数内で await する。
module.exports = async () => {
  const { render } = require("@testing-library/react-native");
  const { createElement } = require("react");
  const { View } = require("react-native");
  const result = await render(createElement(View));
  await result.unmount();
};
